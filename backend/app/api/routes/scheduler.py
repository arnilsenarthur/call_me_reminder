from datetime import datetime
import logging

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.schemas.common import ApiResponse, api_response
from app.services.auth_service import get_current_user, require_admin_user
from app.services.scheduler import add_process_due_job, update_process_due_interval

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/scheduler", tags=["scheduler"])

class SchedulerUpdate(BaseModel):
    poll_seconds: int = Field(ge=1, le=3600)

def _get_scheduler(request: Request) -> BackgroundScheduler | None:
    scheduler = getattr(request.app.state, "scheduler", None)
    if not isinstance(scheduler, BackgroundScheduler):
        return None
    return scheduler

def _job_info(scheduler: BackgroundScheduler) -> dict:
    job = scheduler.get_job("process_due_reminders")
    next_run: datetime | None = getattr(job, "next_run_time", None) if job is not None else None
    return {
        "enabled": job is not None,
        "running": bool(getattr(scheduler, "running", False)),
        "next_run_time": next_run.isoformat() if next_run is not None else None,
    }

@router.get("", response_model=ApiResponse, response_model_exclude_none=True)
def get_scheduler_status(
    request: Request,
    _: object = Depends(get_current_user),
) -> dict:
    scheduler = _get_scheduler(request)
    if scheduler is None:
        return JSONResponse(status_code=503, content=api_response(success=False, message="Scheduler not available"))
    return api_response(success=True, data=_job_info(scheduler))

@router.put("", response_model=ApiResponse, response_model_exclude_none=True)
def update_scheduler(
    request: Request,
    payload: SchedulerUpdate,
    _: object = Depends(require_admin_user),
) -> dict:
    scheduler = _get_scheduler(request)
    if scheduler is None:
        return JSONResponse(status_code=503, content=api_response(success=False, message="Scheduler not available"))
    job = scheduler.get_job("process_due_reminders")
    if job is None:
        logger.info("scheduler.api.enable poll_seconds=%s", payload.poll_seconds)
        add_process_due_job(scheduler, seconds=payload.poll_seconds)
    else:
        logger.info("scheduler.api.update poll_seconds=%s", payload.poll_seconds)
        update_process_due_interval(scheduler, seconds=payload.poll_seconds)
    return api_response(success=True, data=_job_info(scheduler))

@router.post("/pause", response_model=ApiResponse, response_model_exclude_none=True)
def pause_scheduler(
    request: Request,
    _: object = Depends(require_admin_user),
) -> dict:
    scheduler = _get_scheduler(request)
    if scheduler is None:
        return JSONResponse(status_code=503, content=api_response(success=False, message="Scheduler not available"))
    if scheduler.get_job("process_due_reminders") is None:
        return api_response(success=True, data=_job_info(scheduler))
    logger.info("scheduler.api.pause")
    scheduler.pause_job("process_due_reminders")
    return api_response(success=True, data=_job_info(scheduler))

@router.post("/resume", response_model=ApiResponse, response_model_exclude_none=True)
def resume_scheduler(
    request: Request,
    _: object = Depends(require_admin_user),
) -> dict:
    scheduler = _get_scheduler(request)
    if scheduler is None:
        return JSONResponse(status_code=503, content=api_response(success=False, message="Scheduler not available"))
    if scheduler.get_job("process_due_reminders") is None:
        return api_response(success=True, data=_job_info(scheduler))
    logger.info("scheduler.api.resume")
    scheduler.resume_job("process_due_reminders")
    return api_response(success=True, data=_job_info(scheduler))
