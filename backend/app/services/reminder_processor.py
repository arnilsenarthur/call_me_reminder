from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.reminder import Reminder, ReminderStatus
from app.models.reminder_activity import ReminderActivity
from app.services.vapi_client import VapiClient, VapiConfig

def _now_utc() -> datetime:
    return datetime.now(timezone.utc)

def _get_vapi_client() -> VapiClient | None:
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

async def process_due_reminders(db: Session) -> int:
    now = _now_utc()

    stmt = (
        select(Reminder)
        .where(
            and_(
                Reminder.scheduled_for_utc <= now,
                Reminder.status.in_([ReminderStatus.scheduled, ReminderStatus.failed]),
                (Reminder.next_attempt_at_utc.is_(None) | (Reminder.next_attempt_at_utc <= now)),
            )
        )
        .order_by(Reminder.scheduled_for_utc.asc())
        .limit(25)
    )
    reminders = list(db.scalars(stmt).all())

    vapi = _get_vapi_client()
    if vapi is None:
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
        return 0

    processed = 0
    for r in reminders:
        if r.status != ReminderStatus.calling:
            r.status = ReminderStatus.calling
            r.call_started_at_utc = now
            db.add(r)
            _log_activity(db, reminder=r, event_type="calling", status=r.status, message=None)
    db.commit()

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
    return processed
