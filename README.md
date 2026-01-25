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

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

Create `backend/.env` (see the Environment Variables section below).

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

## Environment Variables

The backend reads environment variables from `backend/.env`.

Important: don’t commit real secrets. Use placeholders locally and provide real values only in your local `.env`.

### Backend (`backend/.env`)

These keys are used by `backend/app/core/config.py`.

```env
# App settings
APP_NAME=Call Me Reminder
ENVIRONMENT=development

# Database
DATABASE_URL=sqlite:///./call_me_reminder.db

# CORS (allow frontend to connect)
CORS_ORIGINS=http://localhost:3000

# Scheduler settings
SCHEDULER_POLL_SECONDS=1
REMINDER_MAX_ATTEMPTS=3
REMINDER_RETRY_BACKOFF_SECONDS=20

# Vapi settings (optional - required for real phone calls)
VAPI_API_KEY=YOUR_VAPI_API_KEY
VAPI_PHONE_NUMBER_ID=YOUR_VAPI_PHONE_NUMBER_ID
VAPI_ASSISTANT_ID=YOUR_VAPI_ASSISTANT_ID

# Admin user credentials (seeded automatically)
ADMIN_EMAIL=admin@admin.com
ADMIN_PASSWORD=admin
ADMIN_NAME=Admin User
ADMIN_PHONE_NUMBER=+1234567890

# Regular user credentials (seeded automatically)
USER_EMAIL=user@example.com
USER_PASSWORD=user
USER_NAME=Regular User
USER_PHONE_NUMBER=+1234567890

# Auth settings
AUTH_ACCESS_TOKEN_TTL_MINUTES=60
AUTH_SECRET_KEY=REPLACE_WITH_A_RANDOM_SECRET
```

### Frontend (optional)

You can override the backend URL used by the Next.js rewrites:

```env
NEXT_PUBLIC_BACKEND_URL=http://localhost:8001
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
