"""
User model.

Represents an authenticated user of the system. `user_type` is used for simple
role-based behavior (admin vs user).
"""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

class User(Base):
    """SQLAlchemy ORM model for users."""
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    user_type: Mapped[str] = mapped_column(String(20), default="user", index=True)
    name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    phone_number: Mapped[str | None] = mapped_column(String(32), nullable=True)
    utc_setting: Mapped[str] = mapped_column(String(16), default="auto")
    language: Mapped[str] = mapped_column(String(16), default="en_us")

    is_active: Mapped[bool] = mapped_column(Boolean(), default=True)

    created_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at_utc: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )
