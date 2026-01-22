import re

from pydantic import BaseModel

class ApiFieldError(BaseModel):
    field: str
    problem: str
    message: str

class ApiResponse(BaseModel):
    success: bool
    message: str | None = None
    data: object | None = None
    fields: list[ApiFieldError] | None = None

def _to_jsonable(value: object) -> object:
    if isinstance(value, BaseModel):
        return value.model_dump(exclude_none=True)
    if isinstance(value, list):
        return [_to_jsonable(v) for v in value]
    return value

def _normalize_message_key(message: str) -> str:
    normalized = re.sub(r"[^a-z0-9]+", "_", message.strip().lower())
    normalized = re.sub(r"_+", "_", normalized).strip("_")
    return normalized or "error"

def api_response(
    *,
    success: bool,
    data: object | None = None,
    message: str | None = None,
    fields: list[ApiFieldError] | None = None,
) -> dict:
    payload: dict = {"success": success}
    if message is not None:
        payload["message"] = _normalize_message_key(message) if not success else message
    if data is not None:
        payload["data"] = _to_jsonable(data)
    if fields is not None:
        json_fields = _to_jsonable(fields)
        if isinstance(json_fields, list):
            for fe in json_fields:
                if isinstance(fe, dict) and isinstance(fe.get("message"), str):
                    fe["message"] = _normalize_message_key(fe["message"])
        payload["fields"] = json_fields
    return payload
