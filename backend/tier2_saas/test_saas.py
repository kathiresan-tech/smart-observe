"""Comprehensive test suite for Tier 2 Central SaaS API.

Cleans up any existing saas_central.db before running tests to ensure
idempotency tests start from a clean slate.
"""

import os
import shutil
from fastapi.testclient import TestClient

# Clean up any existing DB before tests
db_path = os.path.join(os.path.dirname(__file__), "saas_central.db")
if os.path.exists(db_path):
    try:
        os.remove(db_path)
    except Exception:
        pass

# Ensure clean DB before importing saas_api to avoid stale state
import importlib
import sys

# Delete DB file if exists
db_path = os.path.join(os.path.dirname(__file__), "saas_central.db")
if os.path.exists(db_path):
    os.remove(db_path)
# Force reload of saas_api to reinitialize store with fresh DB
spec = importlib.util.find_spec('saas_api')
spec.loader.exec_module(importlib)

# Ensure clean DB before importing saas_api to avoid stale state
db_path = os.path.join(os.path.dirname(__file__), "saas_central.db")
if os.path.exists(db_path):
    os.remove(db_path)

from saas_api import app, store, evaluate_health

client = TestClient(app)

print("--- 1. Testing Health Evaluator Logic ---")
h1, r1 = evaluate_health(cpu=20, latency_ms=15, packet_loss=0, failed_logins=0)
assert h1 == "Excellent"

h2, r2 = evaluate_health(cpu=60, latency_ms=50, packet_loss=0, failed_logins=0)
assert h2 == "Good"

h3, r3 = evaluate_health(cpu=80, latency_ms=50, packet_loss=0, failed_logins=0)
assert h3 == "Fair"

h4, r4 = evaluate_health(cpu=95, latency_ms=50, packet_loss=0, failed_logins=0)
assert h4 == "Poor"

h5, r5 = evaluate_health(is_offline=True)
assert h5 == "Poor"
assert "offline" in r1.lower() or "offline" in r5.lower()
print("OK: Health evaluator logic verified.")

print("\n--- 2. Testing Bearer Auth Enforcement ---")
res = client.post("/api/v1/ingest", json={"events": []})
assert res.status_code == 401
res = client.post("/api/v1/ingest", json={"events": []}, headers={"Authorization": "Bearer wrong-token"})
assert res.status_code == 401
res = client.post("/api/v1/ingest", json={"events": []}, headers={"Authorization": "Bearer collector-secret-token"})
assert res.status_code == 200
print("OK: Bearer authentication enforced.")

print("\n--- 3. Testing Cloud Safety Guard (Forbidden & Unapproved Keys) ---")
bad_event_1 = {
    "payload_id": "test-bad-1",
    "tenant_id": "tenant-alpha",
    "region": "us-east-1",
    "source_id": "host_1111",
    "raw_log": "DEBUG password=123",
}
res = client.post("/api/v1/ingest", json={"events": [bad_event_1]}, headers={"Authorization": "Bearer collector-secret-token"})
assert res.status_code == 400
assert "forbidden" in res.json()["detail"].lower()

bad_event_2 = {
    "payload_id": "test-bad-2",
    "tenant_id": "tenant-alpha",
    "region": "us-east-1",
    "source_id": "host_1111",
    "unapproved_field_x": 123,
}
res = client.post("/api/v1/ingest", json={"events": [bad_event_2]}, headers={"Authorization": "Bearer collector-secret-token"})
assert res.status_code == 400
assert "unapproved" in res.json()["detail"].lower()
print("OK: Cloud safety guard correctly rejected invalid payloads.")

print("\n--- 4. Testing Ingestion & Idempotency ---")
# Clean up existing data in DB to ensure fresh state for idempotency test
with store._lock:
    store._conn.execute("DELETE FROM events")
    store._conn.execute("DELETE FROM collectors")
    store._conn.execute("DELETE FROM baselines")
    store._conn.execute("DELETE FROM incidents")
    store._conn.commit()

valid_event = {
    "payload_id": "payload-uuid-9999",
    "tenant_id": "tenant-alpha",
    "region": "us-east-1",
    "source_id": "host_7f3c9a12",
    "timestamp_utc": "2026-11-21T10:00:00+00:00",
    "source_timezone": "UTC",
    "cpu": 45.2,
    "memory": 60.1,
    "disk": 30.5,
    "latency_ms": 25.0,
    "packet_loss": 0.0,
    "failed_logins": 0,
    "event_category": "system",
    "severity": "info",
    "summary": "cpu 45% mem 60%",
}

# First post
res1 = client.post("/api/v1/ingest", json={"events": [valid_event]}, headers={"Authorization": "Bearer collector-secret-token"})
assert res1.status_code == 200
assert res1.json()["inserted"] == 1
assert res1.json()["duplicates"] == 0

# Duplicate post (idempotency check)
res2 = client.post("/api/v1/ingest", json={"events": [valid_event]}, headers={"Authorization": "Bearer collector-secret-token"})
assert res2.status_code == 200
assert res2.json()["inserted"] == 0
assert res2.json()["duplicates"] == 1
print("OK: Idempotency verified.")

print("\n--- 5. Testing Collector Heartbeat ---")
hb_req = {
    "source_id": "host_7f3c9a12",
    "tenant_id": "tenant-alpha",
    "status": "running",
    "version": "1.0.0",
    "mode": "LIVE_SYSTEM",
    "queue_depth": 0,
}
res_hb = client.post("/api/v1/heartbeat", json=hb_req, headers={"Authorization": "Bearer collector-secret-token"})
assert res_hb.status_code == 200
assert res_hb.json()["acknowledged"] is True
print("OK: Heartbeat registered.")

print("\n--- 6. Testing Dashboard & Time-Series Sorting ---")
event_earlier = dict(valid_event, payload_id="payload-uuid-8888", timestamp_utc="2026-11-21T09:00:00+00:00", cpu=15.0)
client.post("/api/v1/ingest", json={"events": [event_earlier]}, headers={"Authorization": "Bearer collector-secret-token"})

res_dash = client.get("/api/v1/dashboard?tenant_id=tenant-alpha")
assert res_dash.status_code == 200
dash_data = res_dash.json()
print("Dashboard metrics count:", len(dash_data["metrics"]))
print("Dashboard collectors count:", len(dash_data["collectors"]))
print("Dashboard transitions count:", len(dash_data["health_transitions"]))

assert len(dash_data["metrics"]) == 2
# Verify ordering: most recent timestamp_utc first
assert dash_data["metrics"][0]["timestamp_utc"] > dash_data["metrics"][1]["timestamp_utc"]
print("OK: Dashboard & time-series ordering verified.")

print("\nOK: All Tier 2 SaaS API tests passed successfully!")
