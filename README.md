# Smart Observe (VEILOPS)

VEILOPS is a React dashboard for infrastructure monitoring, collector
management, incidents, privacy controls, and audit activity. The repository
also contains a local telemetry collector and a FastAPI service that accepts
and stores telemetry.

## Components

- `src/` — React 19, TypeScript, and Vite dashboard.
- `backend/tier1_collector/` — local FastAPI collector with an allow-list
  privacy gate and an outbound event queue.
- `backend/tier2_saas/` — FastAPI ingestion service, frontend bridge, and
  SQLite-backed telemetry store.

## Run the dashboard

**Prerequisites:** Node.js

```powershell
npm ci
Copy-Item .env.example .env.local
```

Set the required backend URL and Firebase values in `.env.local` if those
integrations are enabled. Then start the frontend:

```powershell
npm run dev
```

The app is served at `http://localhost:3000`. To type-check and create a
production bundle, run `npm run lint` and `npm run build`.

## Run the backend services

**Prerequisites:** Python 3.10+

Install and start each service from its own directory:

```powershell
Set-Location backend/tier2_saas
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
$env:TIER2_AUTH_TOKEN = "<set-a-strong-random-token>"
python main.py
```

The Tier 2 API listens on `127.0.0.1:8002`. In a second terminal:

```powershell
Set-Location backend/tier1_collector
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
$env:TIER2_BASE_URL = "http://127.0.0.1:8002"
$env:TIER1_EGRESS_TOKEN = "<set-a-strong-random-token>"
python main.py
```

The collector listens on `127.0.0.1:8001`. Set `TIER2_AUTH_TOKEN` to the same
strong random value before starting Tier 2. Do not use the development
credentials or token defaults for a deployed service.

## Tests and local data

The backend folders contain standalone verification scripts. The Tier 2 test
script deletes and recreates its local SQLite database, so back up any data
before running it. Runtime databases, logs, Python environments, and local
environment files are intentionally excluded from version control.
