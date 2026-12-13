"""Tier 1 Local Collector — FastAPI application.

Endpoints (port 8001):
* ``POST /local/ingest-raw``   — ingest live system or organizer telemetry
* ``POST /local/mode``          — toggle LIVE_SYSTEM / ORGANIZER_STREAM
* ``POST /local/simulate-secret-log`` — inject a fake-secret failed login
* ``GET  /local/egress-proof``  — last 30 audit records (raw vs. outbound)
* ``GET /``                   — Egress Proof Panel (HTML dashboard)

Background:
* Outbox delivery worker (2s) and heartbeat worker (10s) — see ``egress.py``.
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse, HTMLResponse
from pydantic import BaseModel

from . import __version__
from .config import (
    CollectorMode,
    DB_PATH,
    LOCAL_HOST,
    LOCAL_PORT,
    LOG_PATH,
    REGION,
    SOURCE_TIMEZONE,
    TENANT_ID,
)
from .egress import EgressWorker
from .privacy import apply_gate, hash_source_id
from .storage import OutboxStore
from .system_agent import SystemAgent, parse_organizer_stream

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("tier1.collector")

# Module-level state.
store = OutboxStore(DB_PATH)
agent = SystemAgent(LOG_PATH)
source_id = hash_source_id()

# Shared mutable state between the API and the egress worker.
_state: dict[str, Any] = {
    "mode": CollectorMode.LIVE_SYSTEM,
    "last_ingest_ts": None,
    "events_ingested": 0,
}

# --------------------------------------------------------------------------- #
# Lifespan
# --------------------------------------------------------------------------- #
@asynccontextmanager
async def lifespan(app: FastAPI):
    worker = EgressWorker(store, status_provider=_status_payload)
    app.state.worker = worker
    await worker.start()
    logger.info("Tier 1 Collector v%s listening on http://%s:%d", __version__, LOCAL_HOST, LOCAL_PORT)
    yield
    await worker.stop()
    store.close()


app = FastAPI(title="Tier 1 Local Collector", version=__version__, lifespan=lifespan)


# --------------------------------------------------------------------------- #
# Helper for status payload
# --------------------------------------------------------------------------- #
def _status_payload() -> dict[str, Any]:
    return {
        "source_id": source_id,
        "status": "running",
        "version": __version__,
        "mode": _state["mode"].value,
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
    }

# --------------------------------------------------------------------------- #
# Core ingestion path
# --------------------------------------------------------------------------- #
def _stamp_payload(raw: dict[str, Any]) -> dict[str, Any]:
    """Add mandatory identity / provenance fields to a raw payload."""
    data = dict(raw)
    data.setdefault("payload_id", None)  # filled by storage if missing
    data["tenant_id"] = data.get("tenant_id", TENANT_ID)
    data["region"] = data.get("region", REGION)
    data["source_id"] = source_id  # pseudonymous — never the real hostname
    data["source_timezone"] = data.get("source_timezone", SOURCE_TIMEZONE)
    data["timestamp_utc"] = datetime.now(timezone.utc).isoformat()
    return data


def _ingest(raw_payload: dict[str, Any]) -> dict[str, Any]:
    """Full privacy-gated ingest path shared by both sources."""
    stamped = _stamp_payload(raw_payload)
    approved, dropped = apply_gate(stamped)

    # Raw log text is dropped entirely at the gate: if a caller passed a full
    # log field, it must not appear in the approved egress payload.
    approved.pop("log", None)
    approved.pop("raw_log", None)

    payload_id = store.record_event(stamped, approved, dropped)

    _state["last_ingest_ts"] = datetime.now(timezone.utc).isoformat()
    _state["events_ingested"] += 1
    logger.debug(
        "Ingested %s | egress fields=%d dropped=%d",
        payload_id,
        len(approved),
        len(dropped),
    )
    return {
        "payload_id": payload_id,
        "queued": True,
        "dropped_fields": dropped,
        "approved_egress": approved,
    }


# --------------------------------------------------------------------------- #
# Request models
# --------------------------------------------------------------------------- #
class IngestRawRequest(BaseModel):
    payload: dict[str, Any]


class ModeRequest(BaseModel):
    mode: CollectorMode


# --------------------------------------------------------------------------- #
# Endpoints
# --------------------------------------------------------------------------- #
@app.post("/local/ingest-raw")
async def ingest_raw(req: IngestRawRequest) -> JSONResponse:
    """Ingest a raw telemetry event.

    In ``LIVE_SYSTEM`` mode the payload is treated as a live machine sample; in
    ``ORGANIZER_STREAM`` mode it is normalised from the organizer's simulated
    JSON schema.
    """
    raw = req.payload
    if _state["mode"] == CollectorMode.ORGANIZER_STREAM:
        raw = parse_organizer_stream(raw)
    result = _ingest(raw)
    return JSONResponse(result, status_code=202)


@app.post("/local/mode")
async def set_mode(req: ModeRequest) -> JSONResponse:
    """Toggle between LIVE_SYSTEM and ORGANIZER_STREAM modes."""
    _state["mode"] = req.mode
    logger.info("Mode switched to %s", req.mode.value)
    return JSONResponse({"mode": req.mode.value, "source_id": source_id})


@app.get("/local/mode")
async def get_mode() -> JSONResponse:
    return JSONResponse({"mode": _state["mode"].value, "source_id": source_id})


@app.post("/local/simulate-secret-log")
async def simulate_secret_log() -> JSONResponse:
    """Inject a test log line with a fake API key + failed login into app.log.

    In ``LIVE_SYSTEM`` mode the next sample tail will count this as a failed
    login, and the privacy gate will redact the secret before egress.
    """
    line = agent.inject_failed_login()
    return JSONResponse(
        {
            "written": True,
            "line": line,
            "note": "Log kept local; secrets are redacted at the privacy gate.",
        }
    )


@app.get("/local/egress-proof")
async def egress_proof(limit: int = 30) -> JSONResponse:
    """Return the last ``limit`` audit records with raw vs. outbound detail."""
    records = store.recent(limit)
    return JSONResponse(
        {
            "source_id": source_id,
            "mode": _state["mode"].value,
            "queue_depth": store.buffered_count(),
            "total_ingested": _state["events_ingested"],
            "records": records,
        }
    )


@app.get("/local/status")
async def status() -> JSONResponse:
    return JSONResponse(
        {
            "version": __version__,
            "source_id": source_id,
            "mode": _state["mode"].value,
            "queue_depth": store.buffered_count(),
            "last_ingest_ts": _state["last_ingest_ts"],
            "events_ingested": _state["events_ingested"],
            "db_path": DB_PATH,
            "log_path": LOG_PATH,
        }
    )

# --------------------------------------------------------------------------- #
# Egress Proof Panel (GET /)
# --------------------------------------------------------------------------- #
import os

def get_index() -> HTMLResponse:
    """Serve the Egress Proof Panel HTML page."""
    panel_path = os.path.join(os.path.dirname(__file__), "egress_panel.html")
    try:
        with open(panel_path, "r", encoding="utf-8") as f:
            return HTMLResponse(content=f.read())
    except FileNotFoundError:
        return HTMLResponse(content="<h1>Panel Not Available</h1>", status_code=404)

@app.get("/")
async def index() -> HTMLResponse:
    return get_index()


def main() -> None:
    import uvicorn

    uvicorn.run(
        "collector.collector:app",
        host=LOCAL_HOST,
        port=LOCAL_PORT,
        reload=False,
    )


if __name__ == "__main__":
    main()