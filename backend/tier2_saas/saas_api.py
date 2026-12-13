from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends, Header, Query, HTTPException, status, Body
from fastapi.responses import JSONResponse, HTMLResponse
from pydantic import BaseModel
from typing import Any, List, Dict, Optional, Literal, Tuple
import asyncio
import json
import os
import logging
from datetime import datetime, timedelta, timezone
from statistics import mean, stdev
from collections import defaultdict
import sqlite3
import threading

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("tier2.saas")

# --------------------------------------------------------------------------- #
# Configuration
# --------------------------------------------------------------------------- #
AUTH_TOKEN: str = os.getenv("TIER2_AUTH_TOKEN", "collector-secret-token")
DB_PATH: str = os.getenv("TIER2_DB_PATH", os.path.join(os.path.dirname(__file__), "saas_central.db"))
STALE_THRESHOLD_SECONDS: float = 60.0
WATCHDOG_INTERVAL_SECONDS: float = 5.0

ALLOWED_FIELDS: frozenset[str] = frozenset(
    {
        "payload_id",
        "tenant_id",
        "region",
        "source_id",
        "timestamp_utc",
        "source_timezone",
        "cpu",
        "memory",
        "disk",
        "latency_ms",
        "packet_loss",
        "failed_logins",
        "event_category",
        "severity",
        "summary",
    }
)

# Explicit forbidden keys to reject on cloud-side guard
FORBIDDEN_KEYS: frozenset[str] = frozenset(
    {"raw_log", "log", "password", "token", "hostname", "internal_ip", "db_connection_string", "secret_key"}
)


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_iso(ts_str: str) -> Optional[datetime]:
    if not ts_str:
        return None
    try:
        return datetime.fromisoformat(ts_str.replace("Z", "+00:00"))
    except Exception:
        return None

# --------------------------------------------------------------------------- #
# Database Schema
# --------------------------------------------------------------------------- #
_SCHEMA = """
CREATE TABLE IF NOT EXISTS events (
    payload_id       TEXT PRIMARY KEY,
    tenant_id        TEXT NOT NULL,
    region           TEXT NOT NULL,
    source_id        TEXT NOT NULL,
    timestamp_utc    TEXT NOT NULL,
    source_timezone  TEXT NOT NULL,
    cpu              REAL,
    memory           REAL,
    disk             REAL,
    latency_ms       REAL,
    packet_loss      REAL,
    failed_logins    INTEGER,
    event_category   TEXT,
    severity         TEXT,
    summary          TEXT,
    received_at_utc  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_tenant_time ON events (tenant_id, timestamp_utc DESC);
CREATE INDEX IF NOT EXISTS idx_events_source_time ON events (source_id, timestamp_utc DESC);

CREATE TABLE IF NOT EXISTS collectors (
    source_id       TEXT PRIMARY KEY,
    tenant_id       TEXT NOT NULL,
    version         TEXT NOT NULL,
    status          TEXT NOT NULL,
    mode            TEXT NOT NULL,
    queue_depth     INTEGER NOT NULL,
    last_seen_utc   TEXT NOT NULL,
    current_health  TEXT NOT NULL DEFAULT 'Excellent'
);

CREATE TABLE IF NOT EXISTS health_transitions (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id      TEXT NOT NULL,
    tenant_id      TEXT NOT NULL,
    from_state     TEXT NOT NULL,
    to_state       TEXT NOT NULL,
    reason         TEXT NOT NULL,
    timestamp_utc  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_transitions_tenant ON health_transitions (tenant_id, timestamp_utc DESC);

CREATE TABLE IF NOT EXISTS baselines (
    tenant_id      TEXT NOT NULL,
    source_id      TEXT NOT NULL,
    metric         TEXT NOT NULL,
    rolling_mean   REAL NOT NULL,
    rolling_std    REAL NOT NULL,
    last_updated   TEXT NOT NULL,
    PRIMARY KEY (tenant_id, source_id, metric)
);

CREATE TABLE IF NOT EXISTS incidents (
    incident_id          INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id            TEXT NOT NULL,
    source_id            TEXT,
    start_time           TEXT NOT NULL,
    end_time             TEXT,
    correlated_event_count INTEGER NOT NULL DEFAULT 1,
    contributing_signals  TEXT NOT NULL,
    reasoning_path        TEXT NOT NULL,
    recommended_action    TEXT NOT NULL,
    confidence_score      REAL NOT NULL,
    remediation_status    TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
    remediation_log       TEXT
);
CREATE INDEX IF NOT EXISTS idx_incidents_tenant ON incidents (tenant_id, start_time DESC);
"""


class SaaSStore:
    def __init__(self, db_path: str = DB_PATH) -> None:
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            for stmt in _SCHEMA.strip().split(";"):
                stmt = stmt.strip()
                if stmt:
                    self._conn.execute(stmt)
            self._conn.commit()

    def save_events(self, events: List[Dict[str, Any]]) -> tuple[int, int]:
        now = _utcnow_iso()
        inserted = 0
        duplicates = 0
        with self._lock:
            for ev in events:
                pid = ev.get("payload_id")
                if not pid:
                    continue
                try:
                    self._conn.execute(
                        """
                        INSERT INTO events (payload_id, tenant_id, region, source_id, timestamp_utc,
                                            source_timezone, cpu, memory, disk, latency_ms, packet_loss,
                                            failed_logins, event_category, severity, summary, received_at_utc)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            pid,
                            ev.get("tenant_id", "default"),
                            ev.get("region", "unknown"),
                            ev.get("source_id", "unknown"),
                            ev.get("timestamp_utc", now),
                            ev.get("source_timezone", "UTC"),
                            ev.get("cpu"),
                            ev.get("memory"),
                            ev.get("disk"),
                            ev.get("latency_ms"),
                            ev.get("packet_loss"),
                            ev.get("failed_logins"),
                            ev.get("event_category"),
                            ev.get("severity"),
                            ev.get("summary"),
                            now,
                        ),
                    )
                    inserted += 1
                except sqlite3.IntegrityError:
                    duplicates += 1
            self._conn.commit()
        return inserted, duplicates

    def update_collector_heartbeat(
        self,
        source_id: str,
        tenant_id: str,
        version: str,
        status_str: str,
        mode: str,
        queue_depth: int,
        timestamp_utc: str,
    ) -> Optional[Dict[str, Any]]:
        now = _utcnow_iso()
        with self._lock:
            existing = self._conn.execute(
                "SELECT * FROM collectors WHERE source_id = ?", (source_id,)
            ).fetchone()
            curr_health = existing["current_health"] if existing else "Excellent"
            self._conn.execute(
                """
                INSERT INTO collectors (source_id, tenant_id, version, status, mode, queue_depth, last_seen_utc, current_health)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(source_id) DO UPDATE SET
                    tenant_id = excluded.tenant_id,
                    version = excluded.version,
                    status = excluded.status,
                    mode = excluded.mode,
                    queue_depth = excluded.queue_depth,
                    last_seen_utc = excluded.last_seen_utc
                """,
                (source_id, tenant_id or "default", version, status_str, mode, queue_depth, now, curr_health),
            )
            self._conn.commit()
            row = self._conn.execute("SELECT * FROM collectors WHERE source_id = ?", (source_id,)).fetchone()
            return dict(row) if row else None

    def get_collector(self, source_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            row = self._conn.execute("SELECT * FROM collectors WHERE source_id = ?", (source_id,)).fetchone()
            return dict(row) if row else None

    def get_all_collectors(self) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute("SELECT * FROM collectors").fetchall()
            return [dict(r) for r in rows]

    def record_transition(self, source_id: str, tenant_id: str, from_state: str, to_state: str, reason: str) -> None:
        now = _utcnow_iso()
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO health_transitions (source_id, tenant_id, from_state, to_state, reason, timestamp_utc)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (source_id, tenant_id, from_state, to_state, reason, now),
            )
            self._conn.execute(
                "UPDATE collectors SET current_health = ? WHERE source_id = ?", (to_state, source_id)
            )
            self._conn.commit()

    def fetch_dashboard(self, tenant_id: str, limit: int = 50) -> Dict[str, Any]:
        with self._lock:
            events_rows = self._conn.execute(
                """
                SELECT * FROM events
                WHERE tenant_id = ?
                ORDER BY timestamp_utc DESC
                LIMIT ?
                """,
                (tenant_id, limit),
            ).fetchall()
            collectors_rows = self._conn.execute(
                "SELECT * FROM collectors WHERE tenant_id = ?", (tenant_id,)
            ).fetchall()
            transitions_rows = self._conn.execute(
                """
                SELECT * FROM health_transitions
                WHERE tenant_id = ?
                ORDER BY timestamp_utc DESC
                LIMIT ?
                """,
                (tenant_id, limit),
            ).fetchall()
            incidents_rows = self._conn.execute(
                "SELECT * FROM incidents WHERE tenant_id = ? ORDER BY start_time DESC LIMIT ?", (tenant_id, limit)
            ).fetchall()
        return {
            "tenant_id": tenant_id,
            "metrics": [dict(r) for r in events_rows],
            "collectors": [dict(r) for r in collectors_rows],
            "health_transitions": [dict(r) for r in transitions_rows],
            "incidents": [dict(r) for r in incidents_rows],
        }

    def close(self) -> None:
        with self._lock:
            self._conn.close()


# Initialize store singleton
store = SaaSStore(DB_PATH)


def verify_bearer_token(authorization: Optional[str] = Header(None)) -> str:
    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Authorization header",
            headers={"WWW-Authenticate": "Bearer"},
        )
    parts = authorization.split()
    if len(parts) != 2 or parts[0].lower() != "bearer" or parts[1] != AUTH_TOKEN:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Authorization token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return parts[1]


def evaluate_health(
    cpu: Optional[float] = None,
    latency_ms: Optional[float] = None,
    packet_loss: Optional[float] = None,
    failed_logins: Optional[int] = None,
    is_offline: bool = False,
) -> tuple[str, str]:
    if is_offline:
        return "Poor", "Collector offline (>60s since last heartbeat)"

    cpu_val = cpu if cpu is not None else 0.0
    lat_val = latency_ms if latency_ms is not None else 0.0
    loss_val = packet_loss if packet_loss is not None else 0.0
    failed_val = failed_logins if failed_logins is not None else 0

    if cpu_val > 90.0:
        return "Poor", f"Critical CPU usage ({cpu_val:.1f}% > 90%)"
    if loss_val > 10.0:
        return "Poor", f"High packet loss ({loss_val:.1f}% > 10%)"
    if failed_val >= 10:
        return "Poor", f"High failed login volume ({failed_val} >= 10)"

    if cpu_val > 75.0:
        return "Fair", f"Elevated CPU usage ({cpu_val:.1f}% > 75%)"
    if lat_val > 200.0:
        return "Fair", f"Elevated latency ({lat_val:.1f}ms > 200ms)"
    if loss_val > 3.0:
        return "Fair", f"Moderate packet loss ({loss_val:.1f}% > 3%)"
    if failed_val >= 5:
        return "Fair", f"Multiple failed login attempts ({failed_val} >= 5)"

    if cpu_val > 55.0:
        return "Good", f"Moderate CPU load ({cpu_val:.1f}% > 55%)"
    if lat_val > 100.0:
        return "Good", f"Moderate latency ({lat_val:.1f}ms > 100ms)"

    return "Excellent", "System metrics within normal baselines"


async def _watchdog_loop(stop_event: asyncio.Event) -> None:
    while not stop_event.is_set():
        try:
            now = datetime.now(timezone.utc)
            collectors = store.get_all_collectors()
            for col in collectors:
                sid = col["source_id"]
                tid = col["tenant_id"]
                last_seen_str = col.get("last_seen_utc")
                last_seen_dt = _parse_iso(last_seen_str) if last_seen_str else None
                if last_seen_dt:
                    elapsed = (now - last_seen_dt).total_seconds()
                    if elapsed > STALE_THRESHOLD_SECONDS:
                        check_and_update_health(sid, tid, is_offline=True)
        except Exception:
            logger.exception("Watchdog error")

        try:
            await asyncio.wait_for(stop_event.wait(), timeout=WATCHDOG_INTERVAL_SECONDS)
        except asyncio.TimeoutError:
            continue


def check_and_update_health(
    source_id: str,
    tenant_id: str,
    cpu: Optional[float] = None,
    latency_ms: Optional[float] = None,
    packet_loss: Optional[float] = None,
    failed_logins: Optional[int] = None,
    is_offline: bool = False,
) -> None:
    collector = store.get_collector(source_id)
    current_state = collector.get("current_health", "Excellent") if collector else "Excellent"
    new_state, reason = evaluate_health(
        cpu=cpu,
        latency_ms=latency_ms,
        packet_loss=packet_loss,
        failed_logins=failed_logins,
        is_offline=is_offline,
    )
    if new_state != current_state:
        logger.info(
            "Health state transition for %s (%s): %s -> %s (Reason: %s)",
            source_id,
            tenant_id,
            current_state,
            new_state,
            reason,
        )
        store.record_transition(source_id, tenant_id, current_state, new_state, reason)


# --------------------------------------------------------------------------- #
# AIOps Engine
# --------------------------------------------------------------------------- #
CRITICAL_THRESHOLDS = {
    "cpu": 95.0,
    "memory": 95.0,
    "latency_ms": 500.0,
    "packet_loss": 10.0,
    "failed_logins": 10,
}

BASELINE_METRICS = ["cpu", "memory", "latency_ms", "packet_loss", "failed_logins"]
CORRELATION_WINDOW_SECONDS = 60

BASELINE_SCHEMA = """
CREATE TABLE IF NOT EXISTS baselines (
    tenant_id      TEXT NOT NULL,
    source_id      TEXT NOT NULL,
    metric         TEXT NOT NULL,
    rolling_mean   REAL NOT NULL,
    rolling_std    REAL NOT NULL,
    last_updated   TEXT NOT NULL,
    PRIMARY KEY (tenant_id, source_id, metric)
);
"""

INCIDENTS_SCHEMA = """
CREATE TABLE IF NOT EXISTS incidents (
    incident_id          INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id            TEXT NOT NULL,
    source_id            TEXT,
    start_time           TEXT NOT NULL,
    end_time             TEXT,
    correlated_event_count INTEGER NOT NULL DEFAULT 1,
    contributing_signals  TEXT NOT NULL,
    reasoning_path        TEXT NOT NULL,
    recommended_action    TEXT NOT NULL,
    confidence_score      REAL NOT NULL,
    remediation_status    TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
    remediation_log       TEXT
);
CREATE INDEX IF NOT EXISTS idx_incidents_tenant ON incidents (tenant_id, start_time DESC);
"""


def init_aiops_tables() -> None:
    with store._lock:
        for stmt in BASELINE_SCHEMA.strip().split(";"):
            stmt = stmt.strip()
            if stmt:
                store._conn.execute(stmt)
        for stmt in INCIDENTS_SCHEMA.strip().split(";"):
            stmt = stmt.strip()
            if stmt:
                store._conn.execute(stmt)
        store._conn.commit()

init_aiops_tables()


async def update_baselines(tenant_id: str, source_id: str, new_event: Dict[str, Any]) -> None:
    with store._lock:
        events_rows = store._conn.execute(
            """
            SELECT * FROM events
            WHERE tenant_id = ? AND source_id = ?
            ORDER BY timestamp_utc DESC
            LIMIT 25
            """,
            (tenant_id, source_id),
        ).fetchall()
        if len(events_rows) < 5:
            return
        metrics_data = defaultdict(list)
        for row in events_rows:
            for metric in BASELINE_METRICS:
                val = row.get(metric)
                if val is not None:
                    metrics_data[metric].append(val)
        baseline_updates = []
        now = _utcnow_iso()
        for metric, values in metrics_data.items():
            if len(values) < 5:
                continue
            mu = mean(values)
            sigma = stdev(values) if len(values) > 1 else 0.0
            baseline_updates.append((tenant_id, source_id, metric, mu, sigma, now))
        store._conn.executemany(
            "INSERT OR REPLACE INTO baselines VALUES (?, ?, ?, ?, ?, ?)",
            baseline_updates,
        )
        store._conn.commit()


def get_baselines(tenant_id: str, source_id: str) -> Dict[str, Tuple[float, float]]:
    with store._lock:
        rows = store._conn.execute(
            "SELECT metric, rolling_mean, rolling_std FROM baselines WHERE tenant_id = ? AND source_id = ?",
            (tenant_id, source_id),
        ).fetchall()
        return {row["metric"]: (row["rolling_mean"], row["rolling_std"]) for row in rows}


def detect_anomalies(tenant_id: str, source_id: str, event: Dict[str, Any]) -> List[Tuple[str, float]]:
    baselines = get_baselines(tenant_id, source_id)
    anomalies = []
    for metric in BASELINE_METRICS:
        value = event.get(metric)
        if value is None:
            continue
        if metric in baselines:
            mu, sigma = baselines[metric]
            if sigma > 0 and value > mu + 2.5 * sigma:
                anomalies.append((metric, value))
                continue
        critical = CRITICAL_THRESHOLDS.get(metric)
        if critical is not None and value >= critical:
            anomalies.append((metric, value))
    return anomalies


def correlate_anomalies(tenant_id: str, source_id: str, anomalies: List[Tuple[str, float]]) -> Optional[int]:
    if not anomalies:
        return None
    start_time = datetime.now(timezone.utc) - timedelta(seconds=CORRELATION_WINDOW_SECONDS)
    start_time_iso = start_time.isoformat()
    with store._lock:
        incident_rows = store._conn.execute(
            """
            SELECT * FROM incidents
            WHERE tenant_id = ?
            AND (source_id = ? OR source_id IS NULL)
            AND start_time >= ?
            AND remediation_status = 'PENDING_APPROVAL'
            """,
            (tenant_id, source_id, start_time_iso),
        ).fetchall()
        incident_id = None
        for row in incident_rows:
            signals = set(json.loads(row["contributing_signals"]))
            if all(f"{m}@{v}" in signals for m, v in anomalies):
                incident_id = row["incident_id"]
                new_count = row["correlated_event_count"] + 1
                new_signals = list(set(json.loads(row["contributing_signals"]) | {f"{m}@{v}" for m, v in anomalies}))
                self._conn.execute(
                    """
                    UPDATE incidents
                    SET correlated_event_count = ?, contributing_signals = ?, end_time = ?, confidence_score = ?
                    WHERE incident_id = ?
                    """,
                    (new_count, json.dumps(new_signals), _utcnow_iso(), 0.85, incident_id),
                )
                break
        if not incident_id:
            signal_details = [f"{m}={v}" for m, v in anomalies]
            reasoning = f"Correlated {len(anomalies)} anomalies on {source_id} within {CORRELATION_WINDOW_SECONDS}s window"
            action = f"Investigate {source_id} for potential outage"
            store._conn.execute(
                """
                INSERT INTO incidents (tenant_id, source_id, start_time, contributing_signals, reasoning_path, recommended_action, confidence_score)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    tenant_id,
                    source_id,
                    _utcnow_iso(),
                    json.dumps(signal_details),
                    reasoning,
                    action,
                    0.85,
                ),
            )
            incident_id = store._conn.cursor().lastrowid
        return incident_id


def log_remediation_action(incident_id: int, action: str, operator: str) -> None:
    entry = {
        "timestamp": _utcnow_iso(),
        "action": action,
        "operator": operator,
    }
    with store._lock:
        store._conn.execute(
            "UPDATE incidents SET remediation_status = ?, remediation_log = json_insert(remediation_log, json(?), remediation_log) WHERE incident_id = ?",
            (action.upper(), json.dumps(entry), incident_id),
        )
        store._conn.commit()

# Lifespan
@asynccontextmanager
async def lifespan(app: FastAPI):
    stop_event = asyncio.Event()
    watchdog_task = asyncio.create_task(_watchdog_loop(stop_event))
    logger.info("Tier 2 SaaS API running on http://127.0.0.1:8002")
    yield
    stop_event.set()
    watchdog_task.cancel()
    store.close()

from fastapi.middleware.cors import CORSMiddleware

# ... [after initialization] ...

app = FastAPI(title="Tier 2 Central SaaS API", version="1.0.0", lifespan=lifespan)

# Add CORS Middleware — allow the Vite dev server and direct file origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "null",
        "*",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --------------------------------------------------------------------------- #
# Frontend Bridge — adds /api/* routes the React frontend expects
# --------------------------------------------------------------------------- #
from frontend_bridge import router as frontend_bridge_router
app.include_router(frontend_bridge_router)


class IngestBatchRequest(BaseModel):
    events: List[Dict[str, Any]]

class HeartbeatRequest(BaseModel):
    source_id: str
    tenant_id: Optional[str] = "tenant-acme-01"
    status: Optional[str] = "running"
    version: Optional[str] = "1.0.0"
    mode: Optional[str] = "LIVE_SYSTEM"
    queue_depth: Optional[int] = 0
    timestamp_utc: Optional[str] = None

@app.post("/api/v1/ingest")
async def ingest_events(
    req: IngestBatchRequest,
    token: str = Depends(verify_bearer_token),
) -> JSONResponse:
    events = req.events
    if not events:
        return JSONResponse({"inserted": 0, "duplicates": 0, "status": "ok"}, status_code=200)
    for i, ev in enumerate(events):
        keys = set(ev.keys())
        forbidden_hits = keys.intersection(FORBIDDEN_KEYS)
        if forbidden_hits:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Security Gate Violation: Event at index {i} contains forbidden keys: {list(forbidden_hits)}",
            )
        unapproved = keys - ALLOWED_FIELDS
        if unapproved:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Allow-list Violation: Event at index {i} contains unapproved fields: {list(unapproved)}",
            )
    inserted, duplicates = store.save_events(events)
    incident_ids = set()
    for ev in events:
        tid = ev.get("tenant_id", "default")
        sid = ev.get("source_id")
        if not sid:
            continue
        asyncio.create_task(update_baselines(tid, sid, ev))
        anomalies = detect_anomalies(tid, sid, ev)
        if anomalies:
            incident_id = correlate_anomalies(tid, sid, anomalies)
            if incident_id:
                incident_ids.add(incident_id)
    return JSONResponse(
        {
            "inserted": inserted,
            "duplicates": duplicates,
            "total_processed": len(events),
            "status": "success",
            "incident_ids": list(incident_ids),
        },
        status_code=200,
    )

@app.post("/api/v1/heartbeat")
async def heartbeat(
    req: HeartbeatRequest,
    token: str = Depends(verify_bearer_token),
) -> JSONResponse:
    rec = store.update_collector_heartbeat(
        source_id=req.source_id,
        tenant_id=req.tenant_id or "tenant-acme-01",
        version=req.version or "1.0.0",
        status_str=req.status or "running",
        mode=req.mode or "LIVE_SYSTEM",
        queue_depth=req.queue_depth or 0,
        timestamp_utc=req.timestamp_utc or _utcnow_iso(),
    )
    return JSONResponse(
        {
            "acknowledged": True,
            "source_id": req.source_id,
            "current_health": rec.get("current_health", "Excellent") if rec else "Excellent",
        },
        status_code=200,
    )

@app.get("/api/v1/dashboard")
async def get_dashboard(
    tenant_id: str = Query(..., description="Tenant ID to filter metrics"),
    limit: int = Query(50, ge=1, le=500),
) -> JSONResponse:
    dash = store.fetch_dashboard(tenant_id=tenant_id, limit=limit)
    return JSONResponse(dash, status_code=200)

@app.get("/api/v1/health")
async def health_check() -> JSONResponse:
    return JSONResponse({"status": "healthy", "service": "Tier 2 SaaS API", "port": 8002})

@app.get("/health")
async def health_check_root() -> JSONResponse:
    """Top-level health endpoint the frontend checks on startup."""
    return JSONResponse({"status": "healthy", "service": "Tier 2 SaaS API", "port": 8002})

@app.post("/api/v1/incidents/{incident_id:int}/remediate")
async def remediate_incident(
    incident_id: int,
    action: Literal["approve", "rollback"],
    operator: str = Body(..., embed=True),
    token: str = Depends(verify_bearer_token),
) -> JSONResponse:
    log_remediation_action(incident_id, action, operator)
    return JSONResponse(
        {
            "incident_id": incident_id,
            "action": action.upper(),
            "operator": operator,
            "status": "success",
        },
        status_code=200,
    )

@app.get("/api/v1/incidents")
async def list_incidents(
    tenant_id: str = Query(..., description="Tenant ID to filter incidents"),
    token: str = Depends(verify_bearer_token),
) -> JSONResponse:
    with store._lock:
        rows = store._conn.execute(
            "SELECT * FROM incidents WHERE tenant_id = ? ORDER BY start_time DESC", (tenant_id,)
        ).fetchall()
    incidents = [dict(r) for r in rows]
    return JSONResponse(incidents, status_code=200)

@app.get("/")
async def dashboard() -> HTMLResponse:
    try:
        with open("dashboard.html", "r", encoding="utf-8") as f:
            return HTMLResponse(content=f.read())
    except FileNotFoundError:
        return HTMLResponse(content="<h1>Dashboard Not Found</h1>", status_code=404)


def main() -> None:
    import uvicorn
    uvicorn.run("saas_api:app", host="127.0.0.1", port=8002, reload=False)


if __name__ == "__main__":
    main()
