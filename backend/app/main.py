"""
Backend entrypoint for the Call Me Reminder API.

This file wires together:
- FastAPI app initialization and lifespan startup/shutdown hooks
- DB bootstrap: model import, table creation, and lightweight migrations
- Background scheduler startup for processing due reminders
- WebSocket endpoint for pushing reminder updates to the frontend
"""

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.api.error_handlers import register_error_handlers
from app.api.routes.auth import router as auth_router
from app.api.routes.reminders import router as reminders_router
from app.api.routes.scheduler import router as scheduler_router
from app.core.config import settings
from app.core.security import decode_access_token
from app.db.base import Base
from app.db.session import SessionLocal, engine
from app.models.user import User
from app.schemas.common import ApiResponse, api_response
from app.services.auth_service import get_current_user
from app.services.scheduler import build_scheduler

logger = logging.getLogger(__name__)

def _import_models() -> None:
    """
    Import SQLAlchemy models so Base.metadata knows about them before create_all().

    Without importing the model modules, SQLAlchemy won't register the tables on the
    declarative Base, and create_all() would create nothing.
    """
    import importlib

    importlib.import_module("app.models.reminder")
    importlib.import_module("app.models.reminder_activity")
    importlib.import_module("app.models.user")

def _run_migrations(*, default_user_id: str) -> None:
    """
    Apply minimal, idempotent schema migrations.

    This project intentionally avoids a full migration framework; these functions
    "ensure" specific columns/constraints exist in SQLite.
    """
    from app.db.migrations import (
        ensure_reminders_deleted_at_utc,
        ensure_reminders_recurrence_interval_seconds,
        ensure_reminders_status_allows_stopped,
        ensure_reminders_user_id,
        ensure_users_language,
        ensure_users_name,
        ensure_users_phone_number,
        ensure_users_utc_setting,
        ensure_users_user_type,
    )

    with engine.begin() as conn:
        ensure_users_user_type(conn)
        ensure_users_phone_number(conn)
        ensure_users_name(conn)
        ensure_users_utc_setting(conn)
        ensure_users_language(conn)

    with engine.begin() as conn:
        ensure_reminders_user_id(conn, default_user_id=default_user_id)
        ensure_reminders_recurrence_interval_seconds(conn)
        ensure_reminders_deleted_at_utc(conn)
        ensure_reminders_status_allows_stopped(conn)

@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Lifespan hook for startup/shutdown.

    Startup:
    - Ensure models imported and tables created
    - Ensure admin user exists, then run migrations that depend on it
    - Register the running event loop for WS broadcast scheduling
    - Start the background scheduler that triggers reminder processing

    Shutdown:
    - Stop the scheduler cleanly
    """
    _import_models()
    Base.metadata.create_all(bind=engine)
    from app.api.routes.auth import ensure_admin_user

    db = SessionLocal()
    try:
        admin_user = ensure_admin_user(db)
        _run_migrations(default_user_id=admin_user.id)
    finally:
        db.close()

    from app.services.reminder_processor import set_ws_loop
    set_ws_loop(asyncio.get_running_loop())

    scheduler = build_scheduler()
    logger.info("scheduler.starting")
    scheduler.start()
    logger.info("scheduler.started")
    app.state.scheduler = scheduler
    try:
        yield
    finally:
        logger.info("scheduler.stopping")
        scheduler.shutdown(wait=True)
        logger.info("scheduler.stopped")

app = FastAPI(title=settings.app_name, lifespan=lifespan)
register_error_handlers(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router, prefix="/api")
app.include_router(reminders_router, prefix="/api")
app.include_router(scheduler_router, prefix="/api")

@app.websocket("/api/reminders/ws")
async def reminders_ws(websocket: WebSocket) -> None:
    """
    Authenticated WebSocket used by the frontend to receive reminder updates.

    Auth is done via `?token=...` query param (a JWT). Once connected, the socket
    is registered in ReminderWsHub and will receive broadcast payloads when a
    reminder changes state (scheduled -> calling -> completed/failed, etc.).
    """
    token = websocket.query_params.get("token")
    if not token:
        await websocket.close(code=1008)
        return

    user_id = decode_access_token(token=token, secret_key=settings.auth_secret_key)
    if user_id is None:
        await websocket.close(code=1008)
        return

    db = SessionLocal()
    try:
        user = db.get(User, user_id)
    finally:
        db.close()

    if user is None or not user.is_active:
        await websocket.close(code=1008)
        return

    from app.services.reminder_processor import reminder_ws_hub

    await reminder_ws_hub.connect(user_id=user_id, websocket=websocket)
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        return
    finally:
        await reminder_ws_hub.disconnect(user_id=user_id, websocket=websocket)

@app.get("/health", response_model=ApiResponse, response_model_exclude_none=True)
def health() -> ApiResponse:
    """Simple health check used for smoke-testing the API process."""
    return api_response(success=True, data={"status": "ok"})

@app.post("/api/reminders/process-due", response_model=ApiResponse, response_model_exclude_none=True)
async def process_due(_: object = Depends(get_current_user)) -> ApiResponse:
    """
    Manual trigger endpoint for processing due reminders.

    This is mainly useful for local testing; the scheduler calls the same logic.
    """
    from app.services.reminder_processor import process_due_reminders

    db = SessionLocal()
    try:
        logger.info("process_due.endpoint started")
        processed = await process_due_reminders(db)
        logger.info("process_due.endpoint finished processed=%s", processed)
        return api_response(success=True, data={"processed": processed})
    finally:
        db.close()
