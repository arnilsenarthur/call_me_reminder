"""
Reminder activity log schemas.

These are returned by GET /reminders/{id}/activity and consumed by the frontend
to display a localized activity timeline.
"""

from datetime import datetime

from pydantic import BaseModel

class ReminderActivityOut(BaseModel):
    """Response model for a single activity log event."""
    id: str
    reminder_id: str
    user_id: str
    event_type: str
    status: str | None = None
    message: str | None = None
    created_at_utc: datetime

    model_config = {"from_attributes": True}
