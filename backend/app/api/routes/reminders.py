from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import JSONResponse
from sqlalchemy import asc, desc, or_, select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.reminder import Reminder, ReminderStatus
from app.models.reminder_activity import ReminderActivity
from app.models.user import User
from app.schemas.activity import ReminderActivityOut
from app.schemas.common import ApiResponse, api_response
from app.schemas.reminder import ReminderCreate, ReminderOut, ReminderUpdate, SnoozeRequest
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/reminders", tags=["reminders"])

def _now_utc() -> datetime:
    return datetime.now(timezone.utc)

def _log_activity(db: Session, *, reminder: Reminder, user_id: str, event_type: str, status: str | None, message: str | None) -> None:
    db.add(
        ReminderActivity(
            reminder_id=reminder.id,
            user_id=user_id,
            event_type=event_type,
            status=status,
            message=message,
        )
    )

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
    search: str | None = Query(default=None),
    sort: str = Query(default="soonest", pattern="^(soonest|latest)$"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> dict:
    stmt = select(Reminder).where(Reminder.user_id == user.id)

    if status_filter is not None:
        stmt = stmt.where(Reminder.status == status_filter)

    if search:
        like = f"%{search.strip()}%"
        stmt = stmt.where(or_(Reminder.title.ilike(like), Reminder.message.ilike(like)))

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
    stmt = select(Reminder).where(Reminder.id == reminder_id, Reminder.user_id == user.id)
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

    db.add(reminder)
    db.commit()
    db.refresh(reminder)
    _log_activity(db, reminder=reminder, user_id=user.id, event_type="updated", status=reminder.status, message=None)
    db.commit()
    return api_response(success=True, data=ReminderOut.model_validate(reminder))

@router.post("/{reminder_id}/snooze", response_model=ApiResponse, response_model_exclude_none=True)
def snooze_reminder(
    reminder_id: str,
    payload: SnoozeRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    stmt = select(Reminder).where(Reminder.id == reminder_id, Reminder.user_id == user.id)
    reminder = db.scalars(stmt).first()
    if reminder is None:
        return JSONResponse(status_code=404, content=api_response(success=False, message="Reminder not found"))

    reminder.scheduled_for_utc = _now_utc() + timedelta(minutes=payload.minutes)
    reminder.status = ReminderStatus.scheduled
    reminder.next_attempt_at_utc = None
    reminder.last_error = None
    reminder.attempts = 0
    reminder.call_started_at_utc = None
    reminder.call_completed_at_utc = None

    db.add(reminder)
    db.commit()
    db.refresh(reminder)
    _log_activity(
        db,
        reminder=reminder,
        user_id=user.id,
        event_type="snoozed",
        status=reminder.status,
        message=f"{payload.minutes} minutes",
    )
    db.commit()
    return api_response(success=True, data=ReminderOut.model_validate(reminder))

@router.get("/{reminder_id}/activity", response_model=ApiResponse, response_model_exclude_none=True)
def reminder_activity(
    reminder_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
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
    stmt = select(Reminder).where(Reminder.id == reminder_id, Reminder.user_id == user.id)
    reminder = db.scalars(stmt).first()
    if reminder is None:
        return api_response(success=True)
    db.delete(reminder)
    db.commit()
    return api_response(success=True)
