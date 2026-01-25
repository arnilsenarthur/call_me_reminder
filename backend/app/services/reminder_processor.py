"""
Reminder processing worker + WebSocket broadcast hub.

`process_due_reminders()` is the worker entrypoint used by:
- APScheduler periodic job (background processing)
- Manual trigger endpoint (/api/reminders/process-due)

It selects reminders that are due or ready to retry, updates their state, calls
Vapi, logs activity events, and broadcasts reminder updates over WebSockets.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.reminder import Reminder, ReminderStatus
from app.models.reminder_activity import ReminderActivity
from app.schemas.reminder import ReminderOut
from app.services.vapi_client import VapiClient, VapiConfig
from starlette.websockets import WebSocket

def _now_utc() -> datetime:
    """Return current UTC time as a timezone-aware datetime."""
    return datetime.now(timezone.utc)

def _get_vapi_client() -> VapiClient | None:
    """Construct a Vapi client if all required env vars are present."""
    if not (settings.vapi_api_key and settings.vapi_phone_number_id and settings.vapi_assistant_id):
        return None
    return VapiClient(
        VapiConfig(
            api_key=settings.vapi_api_key,
            phone_number_id=settings.vapi_phone_number_id,
            assistant_id=settings.vapi_assistant_id,
        )
    )

def _log_activity(db: Session, *, reminder: Reminder, event_type: str, status: str | None, message: str | None) -> None:
    """
    Append an activity log event for a reminder.

    Events are later shown in the frontend "Log" modal and localized there.
    """
    if reminder.user_id is None:
        return
    db.add(
        ReminderActivity(
            reminder_id=reminder.id,
            user_id=reminder.user_id,
            event_type=event_type,
            status=status,
            message=message,
        )
    )

class ReminderWsHub:
    """
    In-memory WebSocket hub keyed by user id.

    This is not meant to be horizontally scaled; it's sufficient for a single
    process demo app where the frontend connects to the same backend instance.
    """
    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._connections: dict[str, set[WebSocket]] = {}

    async def connect(self, *, user_id: str, websocket: WebSocket) -> None:
        """Accept and register a WebSocket connection for a user."""
        await websocket.accept()
        async with self._lock:
            self._connections.setdefault(user_id, set()).add(websocket)

    async def disconnect(self, *, user_id: str, websocket: WebSocket) -> None:
        """Remove a WebSocket connection; drop the user entry when empty."""
        async with self._lock:
            conns = self._connections.get(user_id)
            if not conns:
                return
            conns.discard(websocket)
            if not conns:
                self._connections.pop(user_id, None)

    async def broadcast(self, *, user_id: str, payload: dict[str, Any]) -> None:
        """Send a JSON payload to all active sockets for a user."""
        async with self._lock:
            targets = list(self._connections.get(user_id, set()))
        if not targets:
            return

        stale: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)

        if stale:
            async with self._lock:
                conns = self._connections.get(user_id)
                if conns:
                    for ws in stale:
                        conns.discard(ws)
                    if not conns:
                        self._connections.pop(user_id, None)

reminder_ws_hub = ReminderWsHub()
_ws_loop: asyncio.AbstractEventLoop | None = None

def set_ws_loop(loop: asyncio.AbstractEventLoop) -> None:
    """Register the event loop used for scheduling broadcast coroutines."""
    global _ws_loop
    _ws_loop = loop

def broadcast_reminder_update(reminder: Reminder) -> None:
    """
    Broadcast a reminder update to the owning user.

    This is called after DB commits so the frontend receives the latest state.
    """
    if reminder.user_id is None:
        return
    if _ws_loop is None:
        return

    payload = {
        "type": "reminder_updated",
        "reminder": ReminderOut.model_validate(reminder).model_dump(mode="json"),
    }
    asyncio.run_coroutine_threadsafe(reminder_ws_hub.broadcast(user_id=reminder.user_id, payload=payload), _ws_loop)

async def process_due_reminders(db: Session) -> int:
    """
    Process due reminders (and retryable failed reminders).

    Returns the number of reminders that successfully completed a call in this run.
    """
    now = _now_utc()

    stmt = (
        select(Reminder)
        .where(
            or_(
                and_(
                    Reminder.status == ReminderStatus.scheduled,
                    Reminder.deleted_at_utc.is_(None),
                    Reminder.scheduled_for_utc <= now,
                ),
                and_(
                    Reminder.status == ReminderStatus.failed,
                    Reminder.deleted_at_utc.is_(None),
                    Reminder.next_attempt_at_utc.is_not(None),
                    Reminder.next_attempt_at_utc <= now,
                ),
            )
        )
        .order_by(Reminder.scheduled_for_utc.asc())
        .limit(25)
    )
    reminders = list(db.scalars(stmt).all())

    vapi = _get_vapi_client()
    if vapi is None:
        # If Vapi isn't configured, mark due reminders as failed and schedule retries.
        for r in reminders:
            r.status = ReminderStatus.failed
            r.attempts += 1
            r.last_error = "Vapi env not configured (set VAPI_API_KEY, VAPI_PHONE_NUMBER_ID, VAPI_ASSISTANT_ID)"
            r.next_attempt_at_utc = now + timedelta(seconds=settings.reminder_retry_backoff_seconds)
            _log_activity(db, reminder=r, event_type="failed", status=r.status, message=r.last_error)
            _log_activity(
                db,
                reminder=r,
                event_type="retry_scheduled",
                status=r.status,
                message=r.next_attempt_at_utc.isoformat() if r.next_attempt_at_utc else None,
            )
        if reminders:
            db.commit()
            for r in reminders:
                db.refresh(r)
                broadcast_reminder_update(r)
        return 0

    processed = 0
    for r in reminders:
        if r.status != ReminderStatus.calling:
            # Transition due reminders into calling state up-front so the UI updates quickly.
            r.status = ReminderStatus.calling
            r.call_started_at_utc = now
            db.add(r)
            _log_activity(db, reminder=r, event_type="calling", status=r.status, message=None)
    db.commit()
    for r in reminders:
        db.refresh(r)
        broadcast_reminder_update(r)

    for r in reminders:
        try:
            await vapi.create_call(customer_number=r.phone_number, reminder_message=r.message)
            r.call_completed_at_utc = _now_utc()
            r.last_error = None
            r.next_attempt_at_utc = None
            r.attempts = 0
            processed += 1
            _log_activity(db, reminder=r, event_type="completed", status=ReminderStatus.completed, message=None)

            if r.recurrence_interval_seconds:
                r.scheduled_for_utc = r.scheduled_for_utc + timedelta(seconds=r.recurrence_interval_seconds)
                r.status = ReminderStatus.scheduled
                r.call_started_at_utc = None
                _log_activity(
                    db,
                    reminder=r,
                    event_type="recurring_rescheduled",
                    status=r.status,
                    message=r.scheduled_for_utc.isoformat(),
                )
            else:
                r.status = ReminderStatus.completed
        except Exception as exc:
            r.status = ReminderStatus.failed
            r.attempts += 1
            r.last_error = str(exc)
            if r.attempts < settings.reminder_max_attempts:
                r.next_attempt_at_utc = _now_utc() + timedelta(
                    seconds=settings.reminder_retry_backoff_seconds * (2 ** (r.attempts - 1))
                )
            else:
                r.next_attempt_at_utc = None
            _log_activity(db, reminder=r, event_type="failed", status=r.status, message=r.last_error)
            if r.next_attempt_at_utc is not None:
                _log_activity(
                    db,
                    reminder=r,
                    event_type="retry_scheduled",
                    status=r.status,
                    message=r.next_attempt_at_utc.isoformat(),
                )
        db.add(r)

    if reminders:
        db.commit()
        for r in reminders:
            db.refresh(r)
            broadcast_reminder_update(r)
    return processed
