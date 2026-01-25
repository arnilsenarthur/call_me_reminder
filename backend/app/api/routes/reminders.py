"""
Reminder CRUD + activity routes.

This router provides endpoints to create, list, update, stop, delete, and view
activity logs for reminders.

All routes are scoped to the authenticated user (user_id in the DB).
"""

import re
import shlex
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import JSONResponse
from sqlalchemy import and_, asc, desc, func, or_, select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.reminder import Reminder, ReminderStatus
from app.models.reminder_activity import ReminderActivity
from app.models.user import User
from app.schemas.activity import ReminderActivityOut
from app.schemas.common import ApiResponse, api_response
from app.schemas.reminder import ReminderCreate, ReminderOut, ReminderUpdate
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/reminders", tags=["reminders"])

def _now_utc() -> datetime:
    """Return current UTC time as a timezone-aware datetime."""
    return datetime.now(timezone.utc)

def _log_activity(db: Session, *, reminder: Reminder, user_id: str, event_type: str, status: str | None, message: str | None) -> None:
    """Append a user-visible activity log event for a reminder."""
    db.add(
        ReminderActivity(
            reminder_id=reminder.id,
            user_id=user_id,
            event_type=event_type,
            status=status,
            message=message,
        )
    )

def _split_search_terms(raw: str) -> list[str]:
    """Split a search string into a small list of terms (supports quoted phrases)."""
    v = raw.strip()
    if not v:
        return []
    try:
        parts = shlex.split(v)
    except ValueError:
        parts = re.split(r"\s+", v)
    return [p.strip() for p in parts if isinstance(p, str) and p.strip()][:8]

def _apply_search(stmt, raw_search: str):
    """Apply a simple AND-of-terms search over title and message fields."""
    terms = _split_search_terms(raw_search)
    if not terms:
        return stmt

    title_l = func.lower(Reminder.title)
    message_l = func.lower(Reminder.message)

    per_term = []
    for term in terms:
        term_l = term.lower()
        like = f"%{term_l}%"
        or_terms = [
            title_l.like(like),
            message_l.like(like),
        ]
        per_term.append(or_(*or_terms))

    return stmt.where(and_(*per_term))

@router.post(
    "",
    response_model=ApiResponse,
    response_model_exclude_none=True,
    status_code=status.HTTP_201_CREATED,
)
def create_reminder(
    payload: ReminderCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Create a new reminder for the authenticated user."""
    scheduled_utc = payload.scheduled_for_utc
    if scheduled_utc.tzinfo is None:
        scheduled_utc = scheduled_utc.replace(tzinfo=timezone.utc)
    scheduled_utc = scheduled_utc.astimezone(timezone.utc)

    if scheduled_utc <= _now_utc():
        return JSONResponse(
            status_code=400,
            content=api_response(success=False, message="scheduled_for_utc_must_be_in_the_future"),
        )

    reminder = Reminder(
        user_id=user.id,
        title=payload.title,
        message=payload.message,
        phone_number=payload.phone_number,
        recurrence_interval_seconds=payload.recurrence_interval_seconds,
        scheduled_for_utc=scheduled_utc,
        timezone="utc",
        status=ReminderStatus.scheduled,
    )
    db.add(reminder)
    db.commit()
    db.refresh(reminder)
    _log_activity(db, reminder=reminder, user_id=user.id, event_type="created", status=reminder.status, message=None)
    db.commit()
    return api_response(success=True, data=ReminderOut.model_validate(reminder))

@router.get("", response_model=ApiResponse, response_model_exclude_none=True)
def list_reminders(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    status_filter: ReminderStatus | None = Query(default=None, alias="status"),
    group: str | None = Query(default=None, pattern="^(active|finished)$"),
    include_deleted: bool = Query(default=False),
    search: str | None = Query(default=None),
    sort: str = Query(default="latest", pattern="^(soonest|latest)$"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> dict:
    """List reminders for the current user with filtering, grouping, and search."""
    stmt = select(Reminder).where(Reminder.user_id == user.id)

    if not include_deleted:
        stmt = stmt.where(Reminder.deleted_at_utc.is_(None))

    if status_filter is not None:
        stmt = stmt.where(Reminder.status == status_filter)

    if group == "active":
        stmt = stmt.where(
            and_(
                Reminder.deleted_at_utc.is_(None),
                or_(
                    Reminder.status.in_([ReminderStatus.scheduled, ReminderStatus.calling]),
                    and_(Reminder.status == ReminderStatus.failed, Reminder.next_attempt_at_utc.is_not(None)),
                ),
            )
        )
    elif group == "finished":
        stmt = stmt.where(
            or_(
                Reminder.deleted_at_utc.is_not(None),
                Reminder.status == ReminderStatus.completed,
                Reminder.status == ReminderStatus.stopped,
                and_(Reminder.status == ReminderStatus.failed, Reminder.next_attempt_at_utc.is_(None)),
            )
        )

    if search:
        stmt = _apply_search(stmt, search)

    if group == "finished":
        stmt = stmt.order_by(desc(Reminder.created_at_utc))
    else:
        order_col = Reminder.scheduled_for_utc
        stmt = stmt.order_by(asc(order_col) if sort == "soonest" else desc(order_col))
    stmt = stmt.limit(limit).offset(offset)

    reminders = list(db.scalars(stmt).all())
    return api_response(success=True, data=[ReminderOut.model_validate(r) for r in reminders])

@router.get("/{reminder_id}", response_model=ApiResponse, response_model_exclude_none=True)
def get_reminder(
    reminder_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Fetch a single reminder by id (user-scoped)."""
    stmt = select(Reminder).where(Reminder.id == reminder_id, Reminder.user_id == user.id)
    reminder = db.scalars(stmt).first()
    if reminder is None:
        return JSONResponse(status_code=404, content=api_response(success=False, message="Reminder not found"))
    return api_response(success=True, data=ReminderOut.model_validate(reminder))

@router.put("/{reminder_id}", response_model=ApiResponse, response_model_exclude_none=True)
def update_reminder(
    reminder_id: str,
    payload: ReminderUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Update reminder fields, resetting scheduling state when schedule is changed."""
    stmt = select(Reminder).where(Reminder.id == reminder_id, Reminder.user_id == user.id, Reminder.deleted_at_utc.is_(None))
    reminder = db.scalars(stmt).first()
    if reminder is None:
        return JSONResponse(status_code=404, content=api_response(success=False, message="Reminder not found"))

    if payload.title is not None:
        reminder.title = payload.title
    if payload.message is not None:
        reminder.message = payload.message
    if payload.phone_number is not None:
        reminder.phone_number = payload.phone_number
    if "recurrence_interval_seconds" in payload.model_fields_set:
        reminder.recurrence_interval_seconds = payload.recurrence_interval_seconds

    if payload.scheduled_for_utc is not None:
        scheduled_utc = payload.scheduled_for_utc
        if scheduled_utc.tzinfo is None:
            scheduled_utc = scheduled_utc.replace(tzinfo=timezone.utc)
        scheduled_utc = scheduled_utc.astimezone(timezone.utc)
        if scheduled_utc <= _now_utc():
            return JSONResponse(
                status_code=400,
                content=api_response(success=False, message="scheduled_for_utc_must_be_in_the_future"),
            )
        reminder.scheduled_for_utc = scheduled_utc
        reminder.status = ReminderStatus.scheduled
        reminder.next_attempt_at_utc = None
        reminder.last_error = None
        reminder.attempts = 0
        reminder.deleted_at_utc = None

    db.add(reminder)
    db.commit()
    db.refresh(reminder)
    _log_activity(db, reminder=reminder, user_id=user.id, event_type="updated", status=reminder.status, message=None)
    db.commit()
    return api_response(success=True, data=ReminderOut.model_validate(reminder))

@router.post("/{reminder_id}/stop", response_model=ApiResponse, response_model_exclude_none=True)
def stop_reminder(
    reminder_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Stop (cancel) a reminder and prevent future calls/retries."""
    stmt = select(Reminder).where(Reminder.id == reminder_id, Reminder.user_id == user.id, Reminder.deleted_at_utc.is_(None))
    reminder = db.scalars(stmt).first()
    if reminder is None:
        return JSONResponse(status_code=404, content=api_response(success=False, message="Reminder not found"))

    reminder.recurrence_interval_seconds = None
    reminder.status = ReminderStatus.stopped
    reminder.next_attempt_at_utc = None
    reminder.last_error = None
    reminder.attempts = 0

    db.add(reminder)
    db.commit()
    db.refresh(reminder)
    _log_activity(db, reminder=reminder, user_id=user.id, event_type="stopped", status=reminder.status, message=None)
    db.commit()
    return api_response(success=True, data=ReminderOut.model_validate(reminder))

@router.get("/{reminder_id}/activity", response_model=ApiResponse, response_model_exclude_none=True)
def reminder_activity(
    reminder_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Return recent activity log events for a reminder (most recent first)."""
    reminder = db.scalars(select(Reminder).where(Reminder.id == reminder_id, Reminder.user_id == user.id)).first()
    if reminder is None:
        return JSONResponse(status_code=404, content=api_response(success=False, message="Reminder not found"))

    stmt = (
        select(ReminderActivity)
        .where(ReminderActivity.reminder_id == reminder_id, ReminderActivity.user_id == user.id)
        .order_by(ReminderActivity.created_at_utc.desc())
        .limit(200)
    )
    events = list(db.scalars(stmt).all())
    return api_response(success=True, data=[ReminderActivityOut.model_validate(e) for e in events])

@router.delete("/{reminder_id}", response_model=ApiResponse, response_model_exclude_none=True)
def delete_reminder(
    reminder_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Soft-delete a reminder by setting deleted_at_utc and logging an event."""
    stmt = select(Reminder).where(Reminder.id == reminder_id, Reminder.user_id == user.id)
    reminder = db.scalars(stmt).first()
    if reminder is None:
        return api_response(success=True)
    if reminder.deleted_at_utc is None:
        reminder.deleted_at_utc = _now_utc()
        reminder.next_attempt_at_utc = None
        reminder.last_error = None
        reminder.attempts = 0
        reminder.recurrence_interval_seconds = None
        _log_activity(db, reminder=reminder, user_id=user.id, event_type="deleted", status="deleted", message=None)
        db.add(reminder)
    db.commit()
    return api_response(success=True)
