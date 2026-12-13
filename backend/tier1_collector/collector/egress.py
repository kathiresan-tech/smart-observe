"""Asynchronous egress worker for Tier 1.

Runs two background loops:

* **Outbox delivery** — every ``EGRESS_INTERVAL_SECONDS``, posts ``BUFFERED``
  records in batches to Tier 2's ``/api/v1/ingest``. If Tier 2 is unreachable
  the records stay ``BUFFERED`` and are retried automatically (no data loss).
* **Heartbeat** — every ``HEARTBEAT_INTERVAL_SECONDS``, posts collector status,
  version and local queue depth to Tier 2's ``/api/v1/heartbeat``.
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

import httpx

from . import __version__
from .config import (
    EGRESS_AUTH_TOKEN,
    EGRESS_BATCH_SIZE,
    EGRESS_INTERVAL_SECONDS,
    HEARTBEAT_INTERVAL_SECONDS,
    HTTP_TIMEOUT_SECONDS,
    TIER2_BASE_URL,
    TIER2_HEARTBEAT_PATH,
    TIER2_INGEST_PATH,
)
from .storage import OutboxStore

logger = logging.getLogger("tier1.egress")


class EgressWorker:
    """Delivers buffered events to Tier 2 and sends heartbeats."""

    def __init__(self, store: OutboxStore, status_provider: Any) -> None:
        self.store = store
        # status_provider: callable returning {"status": ..., "version": ...}
        self.status_provider = status_provider
        self._stop = asyncio.Event()
        self._client = httpx.AsyncClient(
            timeout=HTTP_TIMEOUT_SECONDS,
            headers={"Authorization": f"Bearer {EGRESS_AUTH_TOKEN}"},
        )

    # ------------------------------------------------------------------ #
    # Public control
    # ------------------------------------------------------------------ #
    async def start(self) -> None:
        self._delivery_task = asyncio.create_task(self._delivery_loop())
        self._heartbeat_task = asyncio.create_task(self._heartbeat_loop())
        logger.info("Egress worker started")

    async def stop(self) -> None:
        self._stop.set()
        for task in (getattr(self, "_delivery_task", None), getattr(self, "_heartbeat_task", None)):
            if task:
                task.cancel()
        await self._client.aclose()

    async def flush_once(self) -> int:
        """Single delivery pass; returns number of records sent."""
        return await self._deliver_batch()

    # ------------------------------------------------------------------ #
    # Delivery loop
    # ------------------------------------------------------------------ #
    async def _delivery_loop(self) -> None:
        while not self._stop.is_set():
            try:
                await self._deliver_batch()
            except Exception:
                logger.exception("Delivery pass failed")
            try:
                await asyncio.wait_for(
                    self._stop.wait(), timeout=EGRESS_INTERVAL_SECONDS
                )
            except asyncio.TimeoutError:
                continue

    async def _deliver_batch(self) -> int:
        rows = self.store.fetch_buffered(EGRESS_BATCH_SIZE)
        if not rows:
            return 0

        payloads = [json.loads(r["approved_egress_json"]) for r in rows]
        try:
            resp = await self._client.post(
                f"{TIER2_BASE_URL}{TIER2_INGEST_PATH}", json={"events": payloads}
            )
            if resp.status_code >= 200 and resp.status_code < 300:
                ids = [r["payload_id"] for r in rows]
                self.store.mark_sent(ids)
                logger.info("Delivered %d event(s) to Tier 2", len(ids))
                return len(ids)
            logger.warning(
                "Tier 2 returned %d; keeping %d event(s) buffered",
                resp.status_code,
                len(rows),
            )
        except httpx.HTTPError as exc:
            logger.warning("Tier 2 unreachable (%s); %d event(s) stay buffered", exc, len(rows))
        return 0

    # ------------------------------------------------------------------ #
    # Heartbeat loop
    # ------------------------------------------------------------------ #
    async def _heartbeat_loop(self) -> None:
        while not self._stop.is_set():
            try:
                await self._send_heartbeat()
            except Exception:
                logger.exception("Heartbeat failed")
            try:
                await asyncio.wait_for(
                    self._stop.wait(), timeout=HEARTBEAT_INTERVAL_SECONDS
                )
            except asyncio.TimeoutError:
                continue

    async def _send_heartbeat(self) -> None:
        status = self.status_provider()
        body = {
            "source_id": status.get("source_id", ""),
            "status": status.get("status", "running"),
            "version": status.get("version", __version__),
            "queue_depth": self.store.buffered_count(),
            "mode": status.get("mode", ""),
            "timestamp_utc": status.get("timestamp_utc", ""),
        }
        try:
            resp = await self._client.post(
                f"{TIER2_BASE_URL}{TIER2_HEARTBEAT_PATH}", json=body
            )
            if resp.status_code >= 200 and resp.status_code < 300:
                logger.debug("Heartbeat acknowledged")
        except httpx.HTTPError:
            logger.debug("Heartbeat failed (Tier 2 unreachable) — will retry")
