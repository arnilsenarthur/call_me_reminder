"""
SQLAlchemy declarative base class.

All ORM models inherit from `Base` so they share metadata and can be created via
Base.metadata.create_all().
"""

from sqlalchemy.orm import DeclarativeBase

class Base(DeclarativeBase):
    """Root declarative base for all SQLAlchemy models."""
    pass
