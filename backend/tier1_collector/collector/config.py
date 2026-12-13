"""Central configuration for the Tier 1 Local Collector.

Everything tunable lives here so the rest of the package stays declarative.
"""

from __future__ import annotations

import os
from enum import Enum

# --------------------------------------------------------------------------- #
# Server / transport
# --------------------------------------------------------------------------- #
LOCAL_HOST: str = "127.0.0.1"
LOCAL_PORT: int = 8001

TIER2_BASE_URL: str = os.getenv("TIER2_BASE_URL", "http://127.0.0.1:8002")
TIER2_INGEST_PATH: str = "/api/v1/ingest"
TIER2_HEARTBEAT_PATH: str = "/api/v1/heartbeat"

# Shared secret used for outbound egress auth. In a real deployment this would
# be injected via environment / secret store, never hard-coded.
EGRESS_AUTH_TOKEN: str = os.getenv("TIER1_EGRESS_TOKEN", "collector-secret-token")

# --------------------------------------------------------------------------- #
# Runtime tuning
# --------------------------------------------------------------------------- #
SAMPLE_INTERVAL_SECONDS: float = 2.0
EGRESS_BATCH_SIZE: int = 20
EGRESS_INTERVAL_SECONDS: float = 2.0
HEARTBEAT_INTERVAL_SECONDS: float = 10.0
HTTP_TIMEOUT_SECONDS: float = 5.0

# --------------------------------------------------------------------------- #
# Local storage
# --------------------------------------------------------------------------- #
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH: str = os.getenv("TIER1_DB_PATH", os.path.join(BASE_DIR, "local_buffer.db"))
LOG_PATH: str = os.getenv("TIER1_LOG_PATH", os.path.join(BASE_DIR, "app.log"))

# --------------------------------------------------------------------------- #
# Tenant / region metadata
# --------------------------------------------------------------------------- #
TENANT_ID: str = os.getenv("TIER1_TENANT_ID", "tenant-acme-01")
REGION: str = os.getenv("TIER1_REGION", "us-east-1")
SOURCE_TIMEZONE: str = os.getenv("TIER1_SOURCE_TZ", "UTC")

# --------------------------------------------------------------------------- #
# Allow-list: the ONLY fields permitted to leave Tier 1.
# Any key outside this set is dropped at the gate and recorded in
# ``dropped_fields`` for auditability.
# --------------------------------------------------------------------------- #
ALLOWED_EGRESS_FIELDS: frozenset[str] = frozenset(
    {
        "payload_id",          # UUID4 — unique event id
        "tenant_id",           # logical tenant
        "region",              # deployment region
        "source_id",           # pseudonymous host id (SHA-256 of hostname)
        "timestamp_utc",       # ISO-8601 UTC
        "source_timezone",     # collector's timezone
        "cpu",                 # CPU %
        "memory",              # memory %
        "disk",                # disk %
        "latency_ms",          # TCP probe latency (ms)
        "packet_loss",         # packet loss %
        "failed_logins",       # failed login count
        "event_category",      # e.g. system | security | network
        "severity",            # info | warning | critical
        "summary",             # short, non-sensitive summary text
    }
)


class CollectorMode(str, Enum):
    """Telemetry source mode for the collector."""

    LIVE_SYSTEM = "LIVE_SYSTEM"
    ORGANIZER_STREAM = "ORGANIZER_STREAM"
