from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.schemas.common import ApiFieldError, api_response

def _format_loc(loc: tuple[object, ...]) -> str:
    if not loc:
        return ""
    parts = list(loc)
    if parts and parts[0] in ("body", "query", "path", "header", "cookie"):
        parts = parts[1:]
    return ".".join(str(p) for p in parts)

def _friendly_message(*, field: str, err_type: str, default_msg: str) -> str:
    if err_type == "missing" and field:
        return f"{field} is required"
    return default_msg

def _problem(err_type: str) -> str:
    if err_type == "missing":
        return "missing"
    if "too_short" in err_type:
        return "too_short"
    if "too_long" in err_type:
        return "too_long"
    if "pattern" in err_type:
        return "pattern"
    return "invalid"

def _validation_error_payload(exc: RequestValidationError) -> dict:
    fields: list[ApiFieldError] = []
    for err in exc.errors():
        loc = tuple(err.get("loc") or ())
        field = _format_loc(loc)
        err_type = str(err.get("type") or "invalid")
        msg = str(err.get("msg") or "Invalid value")
        fields.append(
            ApiFieldError(
                field=field,
                problem=_problem(err_type),
                message=_friendly_message(field=field, err_type=err_type, default_msg=msg),
            )
        )
    return api_response(success=False, message="Invalid request", fields=fields)

def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(RequestValidationError)
    async def request_validation_error_handler(_: Request, exc: RequestValidationError):
        return JSONResponse(status_code=422, content=_validation_error_payload(exc))

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(_: Request, exc: StarletteHTTPException):
        detail = exc.detail if isinstance(exc.detail, str) else "Request failed"
        return JSONResponse(
            status_code=exc.status_code,
            content=api_response(success=False, message=detail),
        )
