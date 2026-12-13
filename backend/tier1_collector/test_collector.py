"""End-to-end verification of Tier 1 Collector components and endpoints."""

import json
from fastapi.testclient import TestClient

from collector.collector import app, store, agent
from collector.config import CollectorMode
from collector.privacy import apply_gate, hash_source_id, redact_text

print("--- 1. Testing Privacy Gate ---")
hostname_hash = hash_source_id()
print(f"Hostname hash sample: {hostname_hash}")
assert hostname_hash.startswith("host_") and len(hostname_hash) == 13

raw_log_sample = {
    "payload_id": "11111111-2222-3333-4444-555555555555",
    "cpu": 75.5,
    "memory": 60.0,
    "disk": 45.0,
    "latency_ms": 12.3,
    "packet_loss": 0.0,
    "failed_logins": 2,
    "event_category": "security",
    "severity": "warning",
    "summary": "Failed login attempt password=SecretPass123 token=sk_live_abc123xyz from 10.0.0.5",
    # Sensitive / unapproved fields that must be dropped:
    "raw_log": "DEBUG 2026-11-21 14:00:00 password=SecretPass123 token=sk_live_abc123xyz",
    "internal_ip": "10.0.0.5",
    "db_connection_string": "postgres://user:supersecret@10.0.0.5:5432/db",
}

approved, dropped = apply_gate(raw_log_sample)
print(f"Approved keys: {list(approved.keys())}")
print(f"Dropped keys:  {dropped}")
print(f"Redacted summary: {approved['summary']}")

assert "raw_log" in dropped
assert "internal_ip" in dropped
assert "db_connection_string" in dropped
assert "password=" not in approved["summary"]
assert "sk_live_" not in approved["summary"]
assert "[REDACTED]" in approved["summary"]
assert "[internal-ip]" in approved["summary"]
print("OK: Privacy gate verified.")

print("\n--- 2. Testing FastAPI Endpoints via TestClient ---")
client = TestClient(app)

# GET / (Egress Panel HTML)
res = client.get("/")
print("GET /:", res.status_code, "HTML content length:", len(res.text))
assert res.status_code == 200
assert "Egress Proof Panel" in res.text

# GET /local/status
res = client.get("/local/status")
print("GET /local/status:", res.status_code, res.json())
assert res.status_code == 200

# GET /local/mode
res = client.get("/local/mode")
print("GET /local/mode:", res.status_code, res.json())
assert res.status_code == 200

# POST /local/mode -> switch to ORGANIZER_STREAM
res = client.post("/local/mode", json={"mode": "ORGANIZER_STREAM"})
print("POST /local/mode (ORGANIZER_STREAM):", res.status_code, res.json())
assert res.status_code == 200
assert res.json()["mode"] == "ORGANIZER_STREAM"

# POST /local/ingest-raw in ORGANIZER_STREAM mode
organizer_event = {
    "payload": {
        "cpu_percent": 88.4,
        "memory_percent": 72.1,
        "disk_percent": 55.0,
        "response_time_ms": 45.2,
        "packet_loss_pct": 0.5,
        "logins_failed": 1,
        "secret_key": "sk_live_organizer999",
    }
}
res = client.post("/local/ingest-raw", json=organizer_event)
print("POST /local/ingest-raw:", res.status_code, res.json())
assert res.status_code == 202
assert "secret_key" in res.json()["dropped_fields"]
assert res.json()["approved_egress"]["cpu"] == 88.4

# POST /local/mode -> switch back to LIVE_SYSTEM
res = client.post("/local/mode", json={"mode": "LIVE_SYSTEM"})
assert res.status_code == 200

# POST /local/simulate-secret-log
res = client.post("/local/simulate-secret-log")
print("POST /local/simulate-secret-log:", res.status_code, res.json())
assert res.status_code == 200
assert res.json()["written"] is True

# Sample system & ingest live event
sample = agent.sample()
print("Sampled live system:", sample)
res = client.post("/local/ingest-raw", json={"payload": sample})
assert res.status_code == 202

# GET /local/egress-proof
res = client.get("/local/egress-proof")
proof = res.json()
print("GET /local/egress-proof record count:", len(proof["records"]))
assert res.status_code == 200
assert len(proof["records"]) >= 2

rec = proof["records"][0]
print("\nSample Audit Record:")
print("  payload_id:          ", rec["payload_id"])
print("  raw_local_payload:   ", list(rec["raw_local_payload"].keys()))
print("  approved_egress_json:", list(rec["approved_egress_json"].keys()))
print("  dropped_fields:      ", rec["dropped_fields"])
print("  delivery_status:     ", rec["delivery_status"])
print("  created_at_utc:      ", rec["created_at_utc"])

assert rec["delivery_status"] in ("BUFFERED", "SENT")
print("\nOK: All Endpoints & Audit Proof verified successfully!")
