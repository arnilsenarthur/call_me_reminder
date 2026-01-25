"""
Scheduler admin endpoints.

This router exposes:
- read-only scheduler status for authenticated users
- admin-only controls to change poll interval or pause/resume the reminder job
- admin-only tools to validate Vapi credentials and place a test call
"""

from datetime import datetime
import logging

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
import httpx

from app.core.config import settings
from app.schemas.common import ApiResponse, api_response
from app.services.auth_service import get_current_user, require_admin_user
from app.services.scheduler import add_process_due_job, update_process_due_interval
from app.services.vapi_client import VapiClient, VapiConfig

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/scheduler", tags=["scheduler"])

class SchedulerUpdate(BaseModel):
    """Payload for updating the scheduler poll interval."""
    poll_seconds: int = Field(ge=1, le=3600)

class VapiTestCallRequest(BaseModel):
    """Payload for placing a Vapi test call from the admin UI."""
    phone_number: str
    title: str
    message: str

def _get_scheduler(request: Request) -> BackgroundScheduler | None:
    """Get the BackgroundScheduler instance stored on app.state."""
    scheduler = getattr(request.app.state, "scheduler", None)
    if not isinstance(scheduler, BackgroundScheduler):
        return None
    return scheduler

def _job_info(scheduler: BackgroundScheduler) -> dict:
    """Build a lightweight status snapshot for the frontend."""
    job = scheduler.get_job("process_due_reminders")
    next_run: datetime | None = getattr(job, "next_run_time", None) if job is not None else None
    scheduler_running = bool(getattr(scheduler, "running", False))
    job_running = job is not None and next_run is not None
    return {
        "enabled": job is not None,
        "running": scheduler_running and job_running,
        "next_run_time": next_run.isoformat() if next_run is not None else None,
    }

@router.get("", response_model=ApiResponse, response_model_exclude_none=True)
def get_scheduler_status(
    request: Request,
    _: object = Depends(get_current_user),
) -> dict:
    """Return scheduler/job status for the UI."""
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
    """Enable or update the reminder processing job interval (admin-only)."""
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
    """Pause the reminder processing job (admin-only)."""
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
    """Resume the reminder processing job (admin-only)."""
    scheduler = _get_scheduler(request)
    if scheduler is None:
        return JSONResponse(status_code=503, content=api_response(success=False, message="Scheduler not available"))
    if scheduler.get_job("process_due_reminders") is None:
        return api_response(success=True, data=_job_info(scheduler))
    logger.info("scheduler.api.resume")
    scheduler.resume_job("process_due_reminders")
    return api_response(success=True, data=_job_info(scheduler))

@router.get("/vapi/test", response_model=ApiResponse, response_model_exclude_none=True)
async def test_vapi(_: object = Depends(require_admin_user)) -> dict:
    """Validate that configured Vapi resources exist and are reachable (admin-only)."""
    if not settings.vapi_api_key:
        return JSONResponse(status_code=400, content=api_response(success=False, message="VAPI_API_KEY not set"))
    if not settings.vapi_assistant_id:
        return JSONResponse(status_code=400, content=api_response(success=False, message="VAPI_ASSISTANT_ID not set"))
    if not settings.vapi_phone_number_id:
        return JSONResponse(status_code=400, content=api_response(success=False, message="VAPI_PHONE_NUMBER_ID not set"))

    headers = {"Authorization": f"Bearer {settings.vapi_api_key}"}

    async with httpx.AsyncClient(timeout=15) as client:
        assistant_res = await client.get(f"https://api.vapi.ai/assistant/{settings.vapi_assistant_id}", headers=headers)
        phone_res = await client.get(f"https://api.vapi.ai/phone-number/{settings.vapi_phone_number_id}", headers=headers)
        if phone_res.status_code == 404:
            phone_res = await client.get(f"https://api.vapi.ai/phone-numbers/{settings.vapi_phone_number_id}", headers=headers)

    def ok(res: httpx.Response) -> bool:
        return 200 <= res.status_code < 300

    data = {
        "assistant_ok": ok(assistant_res),
        "assistant_status": assistant_res.status_code,
        "phone_number_ok": ok(phone_res),
        "phone_number_status": phone_res.status_code,
    }
    if data["assistant_ok"] and data["phone_number_ok"]:
        return api_response(success=True, data=data)
    return JSONResponse(status_code=400, content=api_response(success=False, message="Vapi credentials check failed", data=data))

@router.post("/vapi/test-call", response_model=ApiResponse, response_model_exclude_none=True)
async def test_vapi_call(payload: VapiTestCallRequest, _: object = Depends(require_admin_user)) -> dict:
    """Place a test call via Vapi (admin-only)."""
    if not settings.vapi_api_key:
        return JSONResponse(status_code=400, content=api_response(success=False, message="VAPI_API_KEY not set"))
    if not settings.vapi_assistant_id:
        return JSONResponse(status_code=400, content=api_response(success=False, message="VAPI_ASSISTANT_ID not set"))
    if not settings.vapi_phone_number_id:
        return JSONResponse(status_code=400, content=api_response(success=False, message="VAPI_PHONE_NUMBER_ID not set"))

    phone_number = payload.phone_number.strip()
    title = payload.title.strip()
    message = payload.message.strip()
    if not phone_number:
        return JSONResponse(status_code=400, content=api_response(success=False, message="phone_number is required"))
    if not title:
        return JSONResponse(status_code=400, content=api_response(success=False, message="title is required"))
    if not message:
        return JSONResponse(status_code=400, content=api_response(success=False, message="message is required"))

    reminder_message = f"{title}. {message}"
    vapi = VapiClient(
        VapiConfig(
            api_key=settings.vapi_api_key,
            phone_number_id=settings.vapi_phone_number_id,
            assistant_id=settings.vapi_assistant_id,
        )
    )
    try:
        res = await vapi.create_call(customer_number=phone_number, reminder_message=reminder_message)
    except httpx.HTTPStatusError as exc:
        status_code = exc.response.status_code if exc.response is not None else None
        detail = None
        try:
            payload = exc.response.json() if exc.response is not None else None
            if isinstance(payload, dict):
                msg = payload.get("message")
                if isinstance(msg, str) and msg.strip():
                    detail = msg.strip()
                if detail is None:
                    err = payload.get("error")
                    if isinstance(err, str) and err.strip():
                        detail = err.strip()
        except Exception:
            detail = None

        if detail is None and exc.response is not None:
            text = exc.response.text
            if isinstance(text, str) and text.strip():
                detail = text.strip()[:500]

        data = {"status_code": status_code, "detail": detail}
        return JSONResponse(status_code=400, content=api_response(success=False, message="vapi_call_failed_httpstatuserror", data=data))
    except Exception as exc:
        return JSONResponse(status_code=400, content=api_response(success=False, message=f"vapi_call_failed_{exc.__class__.__name__.lower()}"))
    return api_response(success=True, data={"vapi_response": res})
