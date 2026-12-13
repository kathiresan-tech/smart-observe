"""Frontend Bridge Router — maps VeilOps React frontend `/api/*` routes to Tier 2 SaaS data.

The VeilOps React frontend was originally written against a fully-featured
cloud backend at ``veilops.onrender.com``.  The local Tier 2 SaaS API exposes
a different (smaller) set of ``/api/v1/*`` routes.

This module bridges the gap by:
1.  Adding every ``/api/*`` endpoint the frontend calls.
2.  Adapting the existing ``SaaSStore`` data into the shapes the frontend types expect.
3.  Providing a lightweight auth flow (``/api/auth/login`` + ``/api/auth/me``)
    so the frontend can authenticate and render in production mode.

Import this router and ``include_router`` it on the main FastAPI ``app`` after
the core v1 routes are defined.
"""

from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Body, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel

# ---------------------------------------------------------------------------
# Lazy import of the shared store singleton from saas_api
# ---------------------------------------------------------------------------

_store = None

def _get_store():
    global _store
    if _store is None:
        from saas_api import store as _s
        _store = _s
    return _store


# ---------------------------------------------------------------------------
# Auth — simple token-based login for local dev
# ---------------------------------------------------------------------------
# Accept any token matching the existing AUTH_TOKEN or the demo credentials below.
_LOCAL_USERS = {
    "admin@veilops.local": {
        "password": "admin",
        "uid": "local-admin-001",
        "displayName": "Local Admin",
        "role": "owner",
    },
    "analyst@veilops.local": {
        "password": "analyst",
        "uid": "local-analyst-002",
        "displayName": "Local Analyst",
        "role": "analyst",
    },
}

_SESSION_TOKENS: Dict[str, Dict[str, Any]] = {}

AUTH_TOKEN: str = os.getenv("TIER2_AUTH_TOKEN", "collector-secret-token")


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------------------
# Optional bearer check (returns None if no header, doesn't raise)
# ---------------------------------------------------------------------------
def _optional_bearer(authorization: Optional[str] = Header(None)) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.split()
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1]
    return None


router = APIRouter(prefix="/api", tags=["frontend-bridge"])


# ---- Auth endpoints -------------------------------------------------------

class LoginRequest(BaseModel):
    email: str
    password: str


@router.post("/auth/login")
async def login(req: LoginRequest) -> JSONResponse:
    user_rec = _LOCAL_USERS.get(req.email)
    if not user_rec or user_rec["password"] != req.password:
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    token = f"local-{uuid.uuid4().hex[:24]}"
    profile = {
        "uid": user_rec["uid"],
        "email": req.email,
        "displayName": user_rec["displayName"],
        "role": user_rec["role"],
        "organizationId": None,
        "authProvider": "backend",
    }
    _SESSION_TOKENS[token] = profile
    return JSONResponse({"token": token, "user": profile})


@router.get("/auth/me")
async def get_me(tok: Optional[str] = Depends(_optional_bearer)) -> JSONResponse:
    if not tok:
        raise HTTPException(status_code=401, detail="Missing Authorization header")
    # Accept the collector shared token as admin
    if tok == AUTH_TOKEN:
        return JSONResponse({
            "uid": "collector-admin",
            "email": "collector@veilops.local",
            "displayName": "Collector Admin",
            "role": "admin",
            "organizationId": None,
            "authProvider": "token",
        })
    profile = _SESSION_TOKENS.get(tok)
    if not profile:
        raise HTTPException(status_code=401, detail="Token not recognized.")
    return JSONResponse(profile)


# ---- Overview --------------------------------------------------------------

@router.get("/overview")
async def overview(range: str = Query("24h")) -> JSONResponse:
    s = _get_store()
    collectors = s.get_all_collectors()
    connected = [c for c in collectors if c.get("status") == "running"]
    
    # Pull recent events for health trend
    with s._lock:
        events_rows = s._conn.execute(
            "SELECT * FROM events ORDER BY timestamp_utc DESC LIMIT 200"
        ).fetchall()
    events = [dict(r) for r in events_rows]

    # Compute averages from latest events
    cpus = [e["cpu"] for e in events if e.get("cpu") is not None]
    mems = [e["memory"] for e in events if e.get("memory") is not None]
    disks = [e["disk"] for e in events if e.get("disk") is not None]

    # Count incidents
    with s._lock:
        incident_rows = s._conn.execute("SELECT * FROM incidents").fetchall()
    incidents = [dict(r) for r in incident_rows]
    active_incidents = [i for i in incidents if i.get("remediation_status") == "PENDING_APPROVAL"]

    # Build health trend (hourly buckets from events)
    health_trend = []
    if events:
        from collections import defaultdict
        buckets = defaultdict(list)
        for ev in events:
            ts = ev.get("timestamp_utc", "")[:13]  # group by hour
            buckets[ts].append(ev)
        for ts_key in sorted(buckets.keys())[-6:]:
            bucket = buckets[ts_key]
            health_trend.append({
                "timestamp": f"{ts_key}:00:00Z",
                "label": ts_key[-5:] if len(ts_key) >= 5 else ts_key,
                "cpuAvg": round(sum(e.get("cpu", 0) or 0 for e in bucket) / max(len(bucket), 1), 1),
                "memoryAvg": round(sum(e.get("memory", 0) or 0 for e in bucket) / max(len(bucket), 1), 1),
                "diskAvg": round(sum(e.get("disk", 0) or 0 for e in bucket) / max(len(bucket), 1), 1),
                "networkInMbps": 0,
                "networkOutMbps": 0,
                "healthScore": 90,
            })

    summary = {
        "hasTelemetry": len(events) > 0,
        "monitoredServersCount": len(set(e.get("source_id") for e in events if e.get("source_id"))),
        "infrastructureHealthPct": 85 if events else None,
        "activeIncidentsCount": len(active_incidents),
        "criticalIncidentsCount": len([i for i in active_incidents if i.get("confidence_score", 0) > 0.9]),
        "connectedCollectorsCount": len(connected),
        "totalCollectorsCount": len(collectors),
        "avgCpuPct": round(sum(cpus) / max(len(cpus), 1), 1) if cpus else None,
        "avgMemoryPct": round(sum(mems) / max(len(mems), 1), 1) if mems else None,
        "avgDiskPct": round(sum(disks) / max(len(disks), 1), 1) if disks else None,
        "lastTelemetryAt": events[0]["timestamp_utc"] if events else None,
        "healthTrend": health_trend,
    }
    return JSONResponse(summary)


# ---- Infrastructure --------------------------------------------------------

@router.get("/infrastructure")
async def infrastructure() -> JSONResponse:
    s = _get_store()
    with s._lock:
        # Build virtual server nodes from latest events per source_id
        rows = s._conn.execute(
            """
            SELECT e.*, c.status as collector_status, c.current_health
            FROM events e
            LEFT JOIN collectors c ON e.source_id = c.source_id
            WHERE e.rowid IN (
                SELECT MAX(rowid) FROM events GROUP BY source_id
            )
            ORDER BY e.source_id
            """
        ).fetchall()
    
    nodes = []
    for r in [dict(row) for row in rows]:
        health = r.get("current_health", "Good")
        status_map = {"Excellent": "healthy", "Good": "healthy", "Fair": "degraded", "Poor": "critical"}
        nodes.append({
            "id": r.get("source_id", "unknown"),
            "hostname": f"node-{r.get('source_id', 'unknown')[:12]}",
            "ipAddress": "10.0.0.1",
            "os": "Linux",
            "architecture": "x86_64",
            "region": r.get("region", "unknown"),
            "environment": "production",
            "status": status_map.get(health, "healthy"),
            "cpuUsage": r.get("cpu", 0) or 0,
            "memoryUsage": r.get("memory", 0) or 0,
            "diskUsage": r.get("disk", 0) or 0,
            "networkInMbps": 0,
            "networkOutMbps": 0,
            "uptimeSeconds": 86400,
            "lastHeartbeat": r.get("timestamp_utc", _utcnow_iso()),
            "collectorId": r.get("source_id", "unknown"),
            "organizationId": r.get("tenant_id", "default"),
        })
    return JSONResponse(nodes)


# ---- Collectors ------------------------------------------------------------

@router.get("/collectors")
async def get_collectors() -> JSONResponse:
    s = _get_store()
    collectors = s.get_all_collectors()
    result = []
    for c in collectors:
        status_map = {"running": "connected", "stopped": "disconnected"}
        result.append({
            "id": c["source_id"],
            "name": f"collector-{c['source_id'][:8]}",
            "hostname": f"node-{c['source_id'][:12]}",
            "version": c.get("version", "1.0.0"),
            "platform": "Linux",
            "ipAddress": "10.0.0.1",
            "status": status_map.get(c.get("status", ""), "pending"),
            "metricsIntervalSec": 10,
            "enrolledAt": c.get("last_seen_utc", _utcnow_iso()),
            "lastSeenAt": c.get("last_seen_utc"),
            "organizationId": c.get("tenant_id", "default"),
        })
    return JSONResponse(result)


@router.get("/collectors/tokens")
async def get_enrollment_tokens() -> JSONResponse:
    # No enrollment tokens in local — return empty
    return JSONResponse([])


@router.post("/collectors/tokens")
async def create_enrollment_token() -> JSONResponse:
    token_obj = {
        "id": f"tok-{uuid.uuid4().hex[:8]}",
        "label": "Local Dev Token",
        "tokenPreview": "local-****",
        "tokenValue": f"local-{uuid.uuid4().hex[:16]}",
        "createdAt": _utcnow_iso(),
        "expiresAt": None,
        "usedCount": 0,
        "maxUses": None,
        "status": "active",
    }
    return JSONResponse(token_obj, status_code=201)


@router.delete("/collectors/tokens/{token_id}")
async def revoke_enrollment_token(token_id: str) -> JSONResponse:
    return JSONResponse(None, status_code=204)


@router.delete("/collectors/{collector_id}")
async def remove_collector(collector_id: str) -> JSONResponse:
    return JSONResponse(None, status_code=204)


# ---- AI Insights -----------------------------------------------------------

@router.get("/ai-insights")
async def get_ai_insights(range: str = Query("24h")) -> JSONResponse:
    s = _get_store()
    with s._lock:
        transitions = s._conn.execute(
            "SELECT * FROM health_transitions ORDER BY timestamp_utc DESC LIMIT 20"
        ).fetchall()
    
    insights = []
    for t in [dict(r) for r in transitions]:
        severity_map = {"Poor": "critical", "Fair": "high", "Good": "medium", "Excellent": "low"}
        insights.append({
            "id": f"insight-{t.get('id', 0)}",
            "title": f"Health change on {t.get('source_id', 'unknown')[:16]}",
            "summary": t.get("reason", "Health state transition detected"),
            "category": "anomaly",
            "severity": severity_map.get(t.get("to_state", ""), "medium"),
            "confidencePct": 85,
            "affectedNode": t.get("source_id", "unknown"),
            "detectedAt": t.get("timestamp_utc", _utcnow_iso()),
            "recommendation": f"Review {t.get('source_id', 'unknown')} — transitioned from {t.get('from_state')} to {t.get('to_state')}",
            "status": "new",
        })
    return JSONResponse(insights)


@router.patch("/ai-insights/{insight_id}")
async def update_insight_status(insight_id: str, body: dict = Body(...)) -> JSONResponse:
    return JSONResponse({
        "id": insight_id,
        "status": body.get("status", "acknowledged"),
    })


# ---- Incidents (frontend shape) -------------------------------------------

@router.get("/incidents")
async def get_incidents_frontend() -> JSONResponse:
    s = _get_store()
    with s._lock:
        rows = s._conn.execute(
            "SELECT * FROM incidents ORDER BY start_time DESC"
        ).fetchall()
    
    incidents = []
    for r in [dict(row) for row in rows]:
        severity_map = {"PENDING_APPROVAL": "high", "APPROVED_EXECUTED": "medium", "ROLLED_BACK": "low"}
        status_map = {"PENDING_APPROVAL": "open", "APPROVED_EXECUTED": "resolved", "ROLLED_BACK": "acknowledged"}
        incidents.append({
            "id": str(r.get("incident_id", "")),
            "title": f"Incident #{r.get('incident_id', 0)}: {r.get('reasoning_path', 'Correlated anomaly')[:60]}",
            "description": r.get("reasoning_path", ""),
            "severity": severity_map.get(r.get("remediation_status", ""), "medium"),
            "status": status_map.get(r.get("remediation_status", ""), "open"),
            "source": "AIOps Engine",
            "affectedAsset": r.get("source_id", "unknown"),
            "assignedTo": None,
            "createdAt": r.get("start_time", _utcnow_iso()),
            "updatedAt": r.get("end_time") or r.get("start_time", _utcnow_iso()),
            "acknowledgedAt": None,
            "resolvedAt": r.get("end_time") if r.get("remediation_status") == "APPROVED_EXECUTED" else None,
        })
    return JSONResponse(incidents)


@router.post("/incidents")
async def create_incident_frontend(body: dict = Body(...)) -> JSONResponse:
    incident = {
        "id": f"manual-{uuid.uuid4().hex[:8]}",
        "title": body.get("title", "Manual Incident"),
        "description": body.get("description", ""),
        "severity": body.get("severity", "medium"),
        "status": "open",
        "source": "Manual",
        "affectedAsset": body.get("affectedAsset", "unknown"),
        "assignedTo": None,
        "createdAt": _utcnow_iso(),
        "updatedAt": _utcnow_iso(),
        "acknowledgedAt": None,
        "resolvedAt": None,
    }
    return JSONResponse(incident, status_code=201)


@router.patch("/incidents/{incident_id}")
async def update_incident_frontend(incident_id: str, body: dict = Body(...)) -> JSONResponse:
    return JSONResponse({
        "id": incident_id,
        "status": body.get("status", "open"),
        "assignedTo": body.get("assignedTo"),
    })


# ---- Privacy ---------------------------------------------------------------

_privacy_config = {
    "piiRedactionEnabled": True,
    "anonymizeIpAddresses": True,
    "redactHostnames": True,
    "logPayloadScrubbing": True,
    "gdprComplianceMode": False,
    "hipaaComplianceMode": False,
    "telemetryRetentionDays": 90,
    "redactedFieldPatterns": ["password", "token", "secret_key", "db_connection_string"],
    "updatedAt": _utcnow_iso(),
}


@router.get("/privacy")
async def get_privacy() -> JSONResponse:
    return JSONResponse(_privacy_config)


@router.put("/privacy")
async def update_privacy(body: dict = Body(...)) -> JSONResponse:
    _privacy_config.update(body)
    _privacy_config["updatedAt"] = _utcnow_iso()
    return JSONResponse(_privacy_config)


# ---- Data Protection -------------------------------------------------------

_data_protection = {
    "encryptionAtRest": "AES-256-GCM",
    "encryptionInTransit": "TLS 1.3",
    "kmsKeyId": "local-kms-key-001",
    "lastKeyRotationAt": _utcnow_iso(),
    "backupEnabled": True,
    "backupSchedule": "daily",
    "backupRetentionDays": 30,
    "dlpPolicies": [
        {"id": "dlp-1", "name": "PII Scrubbing", "patternType": "regex", "action": "redact", "enabled": True, "scope": "all"},
        {"id": "dlp-2", "name": "Credential Blocking", "patternType": "keyword", "action": "block", "enabled": True, "scope": "ingest"},
    ],
    "updatedAt": _utcnow_iso(),
}


@router.get("/data-protection")
async def get_data_protection() -> JSONResponse:
    return JSONResponse(_data_protection)


@router.put("/data-protection")
async def update_data_protection(body: dict = Body(...)) -> JSONResponse:
    _data_protection.update(body)
    _data_protection["updatedAt"] = _utcnow_iso()
    return JSONResponse(_data_protection)


@router.post("/data-protection/rotate-key")
async def rotate_key() -> JSONResponse:
    _data_protection["kmsKeyId"] = f"local-kms-key-{uuid.uuid4().hex[:6]}"
    _data_protection["lastKeyRotationAt"] = _utcnow_iso()
    return JSONResponse(_data_protection)


# ---- Audit Logs ------------------------------------------------------------

@router.get("/audit-logs")
async def get_audit_logs(range: str = Query("24h")) -> JSONResponse:
    s = _get_store()
    with s._lock:
        transitions = s._conn.execute(
            "SELECT * FROM health_transitions ORDER BY timestamp_utc DESC LIMIT 50"
        ).fetchall()
    
    logs = []
    for t in [dict(r) for r in transitions]:
        logs.append({
            "id": f"audit-{t.get('id', 0)}",
            "timestamp": t.get("timestamp_utc", _utcnow_iso()),
            "actorEmail": "system@veilops.local",
            "actorRole": "system",
            "action": f"health_transition:{t.get('from_state')}→{t.get('to_state')}",
            "resourceType": "collector",
            "resourceId": t.get("source_id", "unknown"),
            "ipAddress": "127.0.0.1",
            "outcome": "success",
            "details": t.get("reason", ""),
        })
    return JSONResponse(logs)


# ---- Organizations ---------------------------------------------------------

_organizations = [
    {
        "id": "org-local-001",
        "name": "Local Development",
        "slug": "local-dev",
        "plan": "Enterprise",
        "status": "active",
        "memberCount": 1,
        "collectorCount": 0,
        "createdAt": _utcnow_iso(),
    }
]


@router.get("/organizations")
async def get_organizations() -> JSONResponse:
    # Update collector count dynamically
    s = _get_store()
    collectors = s.get_all_collectors()
    _organizations[0]["collectorCount"] = len(collectors)
    return JSONResponse(_organizations)


@router.post("/organizations")
async def create_organization(body: dict = Body(...)) -> JSONResponse:
    org = {
        "id": f"org-{uuid.uuid4().hex[:8]}",
        "name": body.get("name", "New Organization"),
        "slug": body.get("slug", "new-org"),
        "plan": "Free",
        "status": "active",
        "memberCount": 1,
        "collectorCount": 0,
        "createdAt": _utcnow_iso(),
    }
    _organizations.append(org)
    return JSONResponse(org, status_code=201)


# ---- Settings --------------------------------------------------------------

_workspace_settings = {
    "alertEmailEnabled": False,
    "alertEmailRecipients": "",
    "slackWebhookUrl": "",
    "pagerDutyEnabled": False,
    "defaultTimeRange": "24h",
    "heartbeatTimeoutSec": 60,
    "sessionTimeoutMinutes": 480,
    "updatedAt": _utcnow_iso(),
}


@router.get("/settings")
async def get_settings() -> JSONResponse:
    return JSONResponse(_workspace_settings)


@router.put("/settings")
async def update_settings(body: dict = Body(...)) -> JSONResponse:
    _workspace_settings.update(body)
    _workspace_settings["updatedAt"] = _utcnow_iso()
    return JSONResponse(_workspace_settings)


# ---- Admin -----------------------------------------------------------------

@router.get("/admin/overview")
async def admin_overview() -> JSONResponse:
    s = _get_store()
    collectors = s.get_all_collectors()
    return JSONResponse({
        "totalUsers": len(_LOCAL_USERS),
        "totalOrganizations": len(_organizations),
        "totalCollectors": len(collectors),
        "apiStatus": "healthy",
        "backendVersion": "1.0.0-local",
        "users": [
            {
                "id": v["uid"],
                "email": k,
                "displayName": v["displayName"],
                "role": v["role"],
                "organizationName": "Local Development",
                "status": "active",
                "lastLoginAt": _utcnow_iso(),
            }
            for k, v in _LOCAL_USERS.items()
        ],
    })


@router.patch("/admin/users/{user_id}/role")
async def update_user_role(user_id: str, body: dict = Body(...)) -> JSONResponse:
    return JSONResponse(None, status_code=204)
