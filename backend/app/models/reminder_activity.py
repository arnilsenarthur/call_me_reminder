"""
ReminderActivity model.

Each row is an append-only log event for a reminder. The backend stores small
structured fields:
- event_type: stable event identifier
- status: status snapshot at the time of the event
- message: optional details (often an error string or an ISO timestamp)
"""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

class ReminderActivity(Base):
    """SQLAlchemy ORM model for reminder activity log entries."""
    __tablename__ = "reminder_activities"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    reminder_id: Mapped[str] = mapped_column(String(36), index=True)
    user_id: Mapped[str] = mapped_column(String(36), index=True)

    event_type: Mapped[str] = mapped_column(String(40))
    status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    message: Mapped[str | None] = mapped_column(Text(), nullable=True)

    created_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
