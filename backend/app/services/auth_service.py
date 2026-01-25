"""
Authentication and authorization dependencies.

FastAPI routes depend on these helpers to:
- parse bearer tokens (OAuth2PasswordBearer)
- load the current user from the DB
- enforce admin-only access for certain endpoints
"""

from __future__ import annotations

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

def ensure_auth_secret(request: Request) -> str:
    """Return the configured JWT secret key."""
    return settings.auth_secret_key

def get_current_user(
    request: Request,
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Resolve the current authenticated user from a bearer token."""
    secret = ensure_auth_secret(request)
    user_id = decode_access_token(token=token, secret_key=secret)
    if user_id is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return user

def get_user_by_email(db: Session, email: str) -> User | None:
    """Lookup a user by email address."""
    stmt = select(User).where(User.email == email)
    return db.scalars(stmt).first()

def require_admin_user(user: User = Depends(get_current_user)) -> User:
    """Guard dependency that only allows admin users to proceed."""
    if user.user_type != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="admin_only")
    return user
