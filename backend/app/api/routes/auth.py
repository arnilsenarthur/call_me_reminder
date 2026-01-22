from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, hash_password, verify_password
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import LoginRequest, MeResponse, RegisterRequest, TokenResponse, UpdateMeRequest
from app.schemas.common import ApiResponse, api_response
from app.services.auth_service import ensure_auth_secret, get_current_user, get_user_by_email

router = APIRouter(prefix="/auth", tags=["auth"])

def ensure_admin_user(db: Session) -> User:
    email = settings.admin_email
    password = settings.admin_password
    name = settings.admin_name
    phone_number = settings.admin_phone_number

    existing = get_user_by_email(db, email)
    if existing is not None:
        if existing.user_type != "admin":
            existing.user_type = "admin"
        if existing.name is None and name:
            existing.name = name
        if existing.phone_number is None and phone_number:
            existing.phone_number = phone_number
        db.add(existing)
        db.commit()
        db.refresh(existing)
        return existing

    user = User(
        email=email,
        password_hash=hash_password(password),
        user_type="admin",
        name=name,
        phone_number=phone_number,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user

def ensure_default_user(db: Session) -> User:
    email = settings.user_email
    password = settings.user_password
    name = settings.user_name
    phone_number = settings.user_phone_number

    existing = get_user_by_email(db, email)
    if existing is not None:
        if existing.user_type != "user":
            existing.user_type = "user"
        if existing.name is None and name:
            existing.name = name
        if existing.phone_number is None and phone_number:
            existing.phone_number = phone_number
        db.add(existing)
        db.commit()
        db.refresh(existing)
        return existing

    user = User(
        email=email,
        password_hash=hash_password(password),
        user_type="user",
        name=name,
        phone_number=phone_number,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user

@router.post("/login", response_model=ApiResponse, response_model_exclude_none=True)
def login(request: Request, payload: LoginRequest, db: Session = Depends(get_db)) -> dict:
    ensure_admin_user(db)
    ensure_default_user(db)

    user = get_user_by_email(db, payload.email)
    if user is None or not verify_password(payload.password, user.password_hash):
        return JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content=api_response(success=False, message="Invalid credentials"),
        )

    secret = ensure_auth_secret(request)
    token = create_access_token(
        subject=user.id,
        secret_key=secret,
        expires_minutes=settings.auth_access_token_ttl_minutes,
    )
    return api_response(success=True, data=TokenResponse(access_token=token))

@router.post("/register", response_model=ApiResponse, response_model_exclude_none=True, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> dict:
    ensure_admin_user(db)
    ensure_default_user(db)

    existing = get_user_by_email(db, payload.email)
    if existing is not None:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content=api_response(success=False, message="Email already registered"),
        )

    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        user_type="user",
        name=payload.name,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return api_response(
        success=True,
        data=MeResponse(
            id=user.id,
            email=user.email,
            user_type=user.user_type,
            name=user.name,
            phone_number=user.phone_number,
        ),
    )

@router.get("/me", response_model=ApiResponse, response_model_exclude_none=True)
def me(user: User = Depends(get_current_user)) -> dict:
    return api_response(
        success=True,
        data=MeResponse(
            id=user.id,
            email=user.email,
            user_type=user.user_type,
            name=user.name,
            phone_number=user.phone_number,
        ),
    )

@router.put("/me", response_model=ApiResponse, response_model_exclude_none=True)
def update_me(payload: UpdateMeRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict:
    if payload.name is not None:
        user.name = payload.name
    if payload.phone_number is not None:
        user.phone_number = payload.phone_number
    db.add(user)
    db.commit()
    db.refresh(user)
    return api_response(
        success=True,
        data=MeResponse(
            id=user.id,
            email=user.email,
            user_type=user.user_type,
            name=user.name,
            phone_number=user.phone_number,
        ),
    )
