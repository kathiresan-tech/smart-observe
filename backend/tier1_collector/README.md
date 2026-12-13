# Tier 1 — Local Collector

Privacy-first local collector for the two-tier AIOps observability platform.
**Strictly separated** from Tier 2 (Central SaaS) — its own folder, its own
SQLite database, no shared files.

## Architecture

```
                    ┌──────────────────────── tier1_collector/ ───────────────────────┐
 LIVE_SYSTEM ──►    │  system_agent.py  (psutil + log tail + TCP probe)              │
 (psutil)          │        │                                                        │
                    │        ▼                                                        │
 ORGANIZER ──►      │  POST /local/ingest-raw ──► _ingest()                          │
 STREAM (JSON)     │                                │                                │
                    │                                ▼                                │
                    │                    privacy.py  (privacy & allow-list gate)     │
                    │                      │ approve | drop │                         │
                    │                      ▼                 ▼                        │
                    │              approved_egress_json   dropped_fields             │
                    │                                │                                │
                    │                                ▼                                │
                    │              storage.py  SQLite local_buffer.db                │
                    │               └─ egress_audit (raw local / approved / dropped) │
                    │                                │                                │
                    │                                ▼                                │
                    │              egress.py  background worker (2s batched POST,     │
                    │                          10s heartbeat, retry-on-outage)       │
                    └──────────────────────────────┬─────────────────────────────────┘
                                                   ▼
                              http://127.0.0.1:8002/api/v1/{ingest,heartbeat}
                                                  Tier 2 (Central SaaS — separate folder)
```

## Run

```bash
cd tier1_collector
python -m venv .venv
.venv\Scripts\activate          # Windows
pip install -r requirements.txt
python main.py                  # starts on http://127.0.0.1:8001
```

## Endpoints (port 8001)

| Method | Path | Purpose |
| ------ | ---- | ------- |
| `GET`  | `/` | Egress Proof Panel (HTML Dashboard) |
| `POST` | `/local/ingest-raw` | Ingest live system or organizer telemetry |
| `POST` | `/local/mode` | Toggle `LIVE_SYSTEM` / `ORGANIZER_STREAM` |
| `GET`  | `/local/mode` | Read current mode |
| `POST` | `/local/simulate-secret-log` | Inject a fake-secret failed login into `app.log` |
| `GET`  | `/local/egress-proof` | Last 30 audit records: raw vs. outbound, dropped fields, status |
| `GET`  | `/local/status` | Collector health + queue depth |

## Privacy guarantees

* **Secrets stripped** — `password=…`, `token=…`, `Bearer …`, `sk_live_…`,
  JWTs, and private IPs are redacted before anything leaves the box.
* **Raw log text never egresses** — log lines are kept in `raw_local_json`
  (local only) and dropped from the outbound payload entirely.
* **Pseudonymous identity** — the real hostname is never sent; `source_id`
  is `host_<sha256(hostname)[:8]>`.
* **Field allow-list** — only `payload_id`, `tenant_id`, `region`, `source_id`,
  `timestamp_utc`, `source_timezone`, `cpu`, `memory`, `disk`, `latency_ms`,
  `packet_loss`, `failed_logins`, `event_category`, `severity`, and `summary`
  may leave Tier 1. Everything else is dropped and audited.

## Outage resilience

Events are written to the local SQLite `egress_audit` table immediately.
A background worker every 2 s posts `BUFFERED` batches to Tier 2. If Tier 2 is
down, records stay `BUFFERED` and are retried automatically — **no data loss**.
A heartbeat every 10 s reports status, version, and local queue depth.

## Demo: prove the privacy gate

1. Start Tier 1.
2. `POST /local/simulate-secret-log` — writes a line with `token=sk_live_…` and a
   failed login to `app.log`.
3. `GET /local/egress-proof` — see `raw_local_payload` (contains the secret,
   kept local) vs. `approved_egress_json` (secret redacted, log dropped) and the
   `dropped_fields` list.
