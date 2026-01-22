from datetime import datetime

from pydantic import BaseModel, Field

from app.models.reminder import ReminderStatus

class ReminderCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    message: str = Field(min_length=1)
    phone_number: str = Field(min_length=8, max_length=32, pattern=r"^\+\d{10,15}$")
    recurrence_interval_seconds: int | None = Field(default=None, ge=60, le=31_536_000)
    scheduled_for_utc: datetime

class ReminderUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    message: str | None = Field(default=None, min_length=1)
    phone_number: str | None = Field(default=None, min_length=8, max_length=32, pattern=r"^\+\d{10,15}$")
    recurrence_interval_seconds: int | None = Field(default=None, ge=60, le=31_536_000)
    scheduled_for_utc: datetime | None = None

class ReminderOut(BaseModel):
    id: str
    title: str
    message: str
    phone_number: str
    recurrence_interval_seconds: int | None
    scheduled_for_utc: datetime
    status: ReminderStatus
    attempts: int
    next_attempt_at_utc: datetime | None
    last_error: str | None
    created_at_utc: datetime
    updated_at_utc: datetime

    model_config = {"from_attributes": True}

class SnoozeRequest(BaseModel):
    minutes: int = Field(ge=1, le=10_080)
