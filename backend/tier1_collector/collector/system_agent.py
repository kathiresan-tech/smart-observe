"""Live system telemetry agent for Tier 1.

Samples real machine metrics via ``psutil``:

* CPU %, memory %, disk %
* Network bandwidth delta (bytes/sec in/out)
* TCP probe latency (ms) and packet-loss estimate
* Tails a local ``app.log`` for failed-login events

The agent produces one telemetry event per sample tick. In ``ORGANIZER_STREAM``
mode this module is bypassed and the organizer's simulated JSON stream is used
instead (see ``collector.py``).
"""

from __future__ import annotations

import json
import os
import socket
import time
from dataclasses import dataclass, field
from typing import Any

import psutil


@dataclass
class NetCounters:
    """Delta of network counters between two ticks."""

    sent_delta: float = 0.0
    recv_delta: float = 0.0
    sent_bytes: float = 0.0
    recv_bytes: float = 0.0


def _read_net_counters() -> NetCounters:
    try:
        io = psutil.net_io_counters()
        return NetCounters(
            sent_bytes=float(io.bytes_sent),
            recv_bytes=float(io.bytes_recv),
        )
    except Exception:
        return NetCounters()


@dataclass
class ProbeResult:
    """Result of the TCP latency probe."""

    latency_ms: float = 0.0
    packet_loss: float = 0.0
    ok: bool = False


def _tcp_latency_probe(host: str = "1.1.1.1", port: int = 80, attempts: int = 3) -> ProbeResult:
    """Measure round-trip latency to ``host`` over TCP.

    A small packet-loss estimate is derived from failed connection attempts.
    Tuned for demo environments: unreachable hosts degrade gracefully rather
    than raising.
    """
    latencies: list[float] = []
    for _ in range(attempts):
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(0.5)
        start = time.perf_counter()
        try:
            sock.connect((host, port))
            latencies.append((time.perf_counter() - start) * 1000.0)
        except OSError:
            pass  # treat as a lost probe
        finally:
            sock.close()
    if not latencies:
        return ProbeResult(latency_ms=0.0, packet_loss=100.0, ok=False)
    loss = ((attempts - len(latencies)) / attempts) * 100.0
    return ProbeResult(latency_ms=sum(latencies) / len(latencies), packet_loss=loss, ok=True)


class SystemAgent:
    """Samples live machine telemetry on demand."""

    def __init__(self, log_path: str) -> None:
        self.log_path = log_path
        self._last_net = _read_net_counters()
        self._last_net_time = time.monotonic()
        self._last_log_offset = 0
        self._log_seen = 0  # running total of failed logins seen

    # ------------------------------------------------------------------ #
    # Network bandwidth delta
    # ------------------------------------------------------------------ #
    def _bandwidth_delta(self) -> tuple[float, float]:
        now = _read_net_counters()
        elapsed = max(time.monotonic() - self._last_net_time, 1e-6)
        sent = max(now.sent_bytes - self._last_net.sent_bytes, 0.0) / elapsed
        recv = max(now.recv_bytes - self._last_net.recv_bytes, 0.0) / elapsed
        self._last_net = now
        self._last_net_time = time.monotonic()
        return sent, recv

    # ------------------------------------------------------------------ #
    # app.log tailing (failed logins)
    # ------------------------------------------------------------------ #
    def _tail_failed_logins(self) -> int:
        """Return the number of *new* failed-login lines since last tick.

        Uses an incremental offset so repeated reads do not double-count.
        """
        try:
            size = os.path.getsize(self.log_path)
        except OSError:
            return 0

        if size < self._last_log_offset:
            self._last_log_offset = 0  # file truncated/rotated

        new_count = 0
        try:
            with open(self.log_path, "r", encoding="utf-8", errors="ignore") as fh:
                fh.seek(self._last_log_offset)
                for line in fh:
                    lowered = line.lower()
                    if ("failed" in lowered and "login" in lowered) or "auth failure" in lowered:
                        new_count += 1
                self._last_log_offset = fh.tell()
        except OSError:
            return 0

        self._log_seen += new_count
        return new_count

    # ------------------------------------------------------------------ #
    # Sample
    # ------------------------------------------------------------------ #
    def sample(self) -> dict[str, Any]:
        """Return a raw telemetry snapshot (before the privacy gate)."""
        cpu = psutil.cpu_percent(interval=None)
        memory = psutil.virtual_memory().percent
        disk = psutil.disk_usage("/").percent
        sent_bps, recv_bps = self._bandwidth_delta()
        probe = _tcp_latency_probe()
        failed = self._tail_failed_logins()

        # Non-sensitive summary of the live sample.
        summary = (
            f"cpu {cpu:.0f}% mem {memory:.0f}% disk {disk:.0f}% "
            f"net in {recv_bps / 1024:.1f}KB/s out {sent_bps / 1024:.1f}KB/s"
        )
        if failed:
            summary += f" | {failed} failed login(s)"

        return {
            "event_category": "system",
            "severity": "critical" if failed else ("warning" if cpu > 90 else "info"),
            "cpu": round(cpu, 2),
            "memory": round(memory, 2),
            "disk": round(disk, 2),
            "latency_ms": round(probe.latency_ms, 2),
            "packet_loss": round(probe.packet_loss, 2),
            "failed_logins": failed,
            "summary": summary,
            # internal-only context (dropped at gate, kept in raw for audit)
            "network_sent_bps": round(sent_bps, 2),
            "network_recv_bps": round(recv_bps, 2),
        }

    # ------------------------------------------------------------------ #
    # Test hooks
    # ------------------------------------------------------------------ #
    def inject_failed_login(self, secret_value: str = "sk_live_testkey1234567890") -> str:
        """Append a synthetic failed-login line with a fake API key to app.log.

        Returns the line written (for demonstration / proof of gate).
        """
        line = (
            f"{time.strftime('%Y-%m-%d %H:%M:%S')} "
            f"WARN auth failure user=admin ip=10.0.0.7 "
            f"token={secret_value} reason='invalid credentials'\n"
        )
        with open(self.log_path, "a", encoding="utf-8") as fh:
            fh.write(line)
        return line.strip()


# --------------------------------------------------------------------------- #
# Organizer simulated stream
# --------------------------------------------------------------------------- #
def parse_organizer_stream(raw: dict[str, Any]) -> dict[str, Any]:
    """Normalise an organizer-supplied simulated telemetry event.

    Accepts the organizer's JSON structure and maps it onto the internal
    raw payload shape, so both ingestion paths converge on the same gate.
    """
    data = dict(raw)

    # Allow the organizer to supply a full raw payload, or individual fields.
    if "payload" in data and isinstance(data["payload"], dict):
        data.update(data.pop("payload"))

    # Map common organizer field aliases to canonical names.
    aliases = {
        "cpu_usage": "cpu",
        "cpu_percent": "cpu",
        "mem_usage": "memory",
        "memory_percent": "memory",
        "disk_usage": "disk",
        "disk_percent": "disk",
        "response_time_ms": "latency_ms",
        "latency": "latency_ms",
        "loss_pct": "packet_loss",
        "packet_loss_pct": "packet_loss",
        "failed_login_count": "failed_logins",
        "logins_failed": "failed_logins",
    }
    for src, dst in aliases.items():
        if src in data and dst not in data:
            data[dst] = data[src]

    data.setdefault("event_category", "system")
    data.setdefault("severity", "info")
    data.setdefault("summary", "organizer stream event")
    return data


def load_simulated_fixture(path: str) -> list[dict[str, Any]]:
    """Load a JSON array of simulated events from ``path``."""
    with open(path, "r", encoding="utf-8") as fh:
        data = json.load(fh)
    if isinstance(data, dict):
        data = data.get("events", [])
    return [parse_organizer_stream(e) for e in data]
