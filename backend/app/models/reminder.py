"""
Reminder model + status enum.

Reminders are scheduled call jobs for a given user. The scheduler/worker updates
status and attempts fields as calls are attempted and retried.
"""

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

class ReminderStatus(str, enum.Enum):
    """Finite state machine for a reminder lifecycle."""
    scheduled = "scheduled"
    calling = "calling"
    completed = "completed"
    stopped = "stopped"
    failed = "failed"

class Reminder(Base):
    """SQLAlchemy ORM model for reminders."""
    __tablename__ = "reminders"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))

    user_id: Mapped[str | None] = mapped_column(String(36), index=True, nullable=True)

    title: Mapped[str] = mapped_column(String(120))
    message: Mapped[str] = mapped_column(Text())
    phone_number: Mapped[str] = mapped_column(String(32))

    scheduled_for_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    timezone: Mapped[str] = mapped_column(String(64), default="utc")

    status: Mapped[ReminderStatus] = mapped_column(
        Enum(ReminderStatus, name="reminder_status"),
        default=ReminderStatus.scheduled,
        index=True,
    )

    attempts: Mapped[int] = mapped_column(Integer(), default=0)
    next_attempt_at_utc: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    last_error: Mapped[str | None] = mapped_column(Text(), nullable=True)

    recurrence_interval_seconds: Mapped[int | None] = mapped_column(Integer(), nullable=True)

    call_started_at_utc: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    call_completed_at_utc: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_at_utc: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)

    created_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at_utc: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )
