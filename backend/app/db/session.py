"""
Database engine + session factory.

This project uses SQLAlchemy sessions via a FastAPI dependency (`get_db`) for API
routes and creates direct sessions in background jobs where needed.
"""

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings

engine = create_engine(
    settings.database_url,
    connect_args={"check_same_thread": False}
    if settings.database_url.startswith("sqlite")
    else {},
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

def get_db():
    """FastAPI dependency that yields a DB session and guarantees close()."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
