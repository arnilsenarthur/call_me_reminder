"""
Auth and password helpers.

- Password hashing uses Passlib with PBKDF2-SHA256.
- Access tokens are HS256 JWTs containing `sub` (user id), `iat`, and `exp`.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from jose import JWTError, jwt
from passlib.context import CryptContext

pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")

def hash_password(password: str) -> str:
    """Hash a plaintext password for storage."""
    return pwd_context.hash(password)

def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored hash."""
    return pwd_context.verify(password, password_hash)

def create_access_token(*, subject: str, secret_key: str, expires_minutes: int) -> str:
    """Create a short-lived access token encoding the user id as `sub`."""
    now = datetime.now(timezone.utc)
    payload = {
        "sub": subject,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=expires_minutes)).timestamp()),
    }
    return jwt.encode(payload, secret_key, algorithm="HS256")

def decode_access_token(*, token: str, secret_key: str) -> str | None:
    """Decode a token and return its subject (user id) if valid."""
    try:
        payload = jwt.decode(token, secret_key, algorithms=["HS256"])
        subject = payload.get("sub")
        if not isinstance(subject, str) or not subject:
            return None
        return subject
    except JWTError:
        return None
