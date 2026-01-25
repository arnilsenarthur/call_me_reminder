# Call Me Reminder

Full-stack demo app for scheduling call reminders.

- Frontend: Next.js (App Router) + TypeScript
- Backend: FastAPI + SQLAlchemy (SQLite by default) + APScheduler
- Realtime updates: WebSocket push from backend to frontend

## Setup (step-by-step)

### Prereqs

- Node.js (for the frontend)
- Python 3.11+ (recommended) (for the backend)

### 1) Backend

You can run the backend without a virtualenv, but using one is recommended to avoid dependency conflicts with other Python projects on your machine.

Option A (recommended): use a virtualenv

```bash
cd backend
python -m venv .venv

# PowerShell (Windows)
.\.venv\Scripts\Activate.ps1

# cmd.exe (Windows)
.\.venv\Scripts\activate.bat

# macOS/Linux
source .venv/bin/activate

pip install -r requirements.txt
```

Option B (quick): install into your system Python

```bash
cd backend
python -m pip install -r requirements.txt
```

`backend/.env` is committed in this repo for convenience.

Run the API:

```bash
cd backend
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

Backend URLs:

- Health: http://localhost:8001/health
- OpenAPI docs: http://localhost:8001/docs

### 2) Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend URL:

- App: http://localhost:3000

The frontend uses Next.js rewrites so requests to `/api/*` are proxied to the backend (by default `http://localhost:8001`).

### Quick start (Windows)

If you’re on Windows, you can start both servers with:

```bat
dev.bat
```

## Vapi Keys (for testing)

Conventionally, API keys should not be committed. For this project, the `.env` is committed, and the Vapi keys are also listed here to make testing easier.

```env
VAPI_API_KEY=d6c681f6-1ef7-4375-a35b-04726aff57ba
VAPI_PHONE_NUMBER_ID=f3b35886-85cb-4b36-85b9-dbd503be74e9
VAPI_ASSISTANT_ID=65876f11-320f-4211-996a-ff3b3b42a46c
```

## How Scheduling Works

- The backend starts an in-process APScheduler on startup (`backend/app/main.py`).
- The scheduler runs every `SCHEDULER_POLL_SECONDS` and triggers the reminder worker (`backend/app/services/scheduler.py`).
- The worker selects due reminders (and retryable failed reminders), updates their status, calls Vapi (if configured), writes activity log entries, and broadcasts updates to connected clients (`backend/app/services/reminder_processor.py`).

## How To Test The Call Workflow Quickly

### Option A: Full call (requires Vapi keys)

1. Set `VAPI_API_KEY`, `VAPI_PHONE_NUMBER_ID`, and `VAPI_ASSISTANT_ID` in `backend/.env`.
2. Start backend + frontend.
3. Sign in using the seeded admin credentials (`ADMIN_EMAIL` / `ADMIN_PASSWORD`).
4. Create a reminder scheduled ~10–30 seconds in the future with a valid E.164 phone number.
5. Watch the reminder transition: Scheduled → Calling → Completed (or Failed + retries). Open the “Log” modal to see activity events.

You can also validate Vapi credentials and place a test call via the admin endpoints (see `ROUTES.md` and `ROUTES_TEST.http`).

### Option B: Local scheduler + retries (no Vapi keys)

If Vapi isn’t configured, the worker marks due reminders as failed and schedules retries, which is useful to verify the scheduling and log UI without making real calls.

1. Leave `VAPI_*` unset.
2. Start backend + frontend.
3. Create a reminder due in ~10 seconds.
4. Watch it fail and schedule retries based on `REMINDER_MAX_ATTEMPTS` and `REMINDER_RETRY_BACKOFF_SECONDS`.

### Manual trigger (for testing)

The backend exposes a manual processing endpoint:

- `POST /api/reminders/process-due` (auth required)

## Resetting The Database

Default DB is SQLite at `backend/call_me_reminder.db`.

To reset:

1. Stop the backend process.
2. Delete `backend/call_me_reminder.db`.
3. Start the backend again (it recreates tables and seed users on startup).
