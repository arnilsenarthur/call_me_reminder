from contextlib import asynccontextmanager
import logging

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.auth import router as auth_router
from app.api.routes.reminders import router as reminders_router
from app.api.routes.scheduler import router as scheduler_router
from app.api.error_handlers import register_error_handlers
from app.core.config import settings
from app.db.base import Base
from app.db.session import engine
from app.services.scheduler import build_scheduler
from app.services.auth_service import get_current_user
from app.schemas.common import ApiResponse, api_response

logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    import importlib

    importlib.import_module("app.models.reminder")
    importlib.import_module("app.models.reminder_activity")
    importlib.import_module("app.models.user")

    Base.metadata.create_all(bind=engine)
    from app.api.routes.auth import ensure_admin_user
    from app.db.migrations import (
        ensure_reminders_recurrence_interval_seconds,
        ensure_reminders_user_id,
        ensure_users_name,
        ensure_users_phone_number,
        ensure_users_user_type,
    )
    from app.db.session import SessionLocal

    with engine.begin() as conn:
        ensure_users_user_type(conn)
        ensure_users_phone_number(conn)
        ensure_users_name(conn)

    db = SessionLocal()
    try:
        admin_user = ensure_admin_user(db)
        with engine.begin() as conn:
            ensure_reminders_user_id(conn, default_user_id=admin_user.id)
            ensure_reminders_recurrence_interval_seconds(conn)
    finally:
        db.close()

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

@app.get("/health", response_model=ApiResponse, response_model_exclude_none=True)
def health() -> ApiResponse:
    return api_response(success=True, data={"status": "ok"})

@app.post("/api/reminders/process-due", response_model=ApiResponse, response_model_exclude_none=True)
async def process_due(_: object = Depends(get_current_user)) -> ApiResponse:
    from app.db.session import SessionLocal
    from app.services.reminder_processor import process_due_reminders

    db = SessionLocal()
    try:
        logger.info("process_due.endpoint started")
        processed = await process_due_reminders(db)
        logger.info("process_due.endpoint finished processed=%s", processed)
        return api_response(success=True, data={"processed": processed})
    finally:
        db.close()
