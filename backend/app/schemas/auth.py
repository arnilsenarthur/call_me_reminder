"""
Auth-related request/response schemas.

These Pydantic models define the request payload contract for login/register/me.
Validation errors are handled globally by the error handler and returned in the
shared ApiResponse envelope.
"""

from pydantic import BaseModel, Field, model_validator

class LoginRequest(BaseModel):
    """Login payload."""
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=255)

class TokenResponse(BaseModel):
    """Bearer token response returned on successful login."""
    access_token: str
    token_type: str = "bearer"

class MeResponse(BaseModel):
    """Current user profile returned by /auth/me and after register."""
    id: str
    email: str
    user_type: str
    name: str | None = None
    phone_number: str | None = None
    utc_setting: str = "auto"
    language: str = "en_us"

class UpdateMeRequest(BaseModel):
    """Profile update payload. At least one field must be provided."""
    name: str | None = Field(default=None, min_length=1, max_length=120)
    phone_number: str | None = Field(default=None, min_length=8, max_length=32, pattern=r"^\+\d{10,15}$")
    utc_setting: str | None = Field(default=None, pattern=r"^(auto|utc)$")
    language: str | None = Field(default=None, pattern=r"^(en_us|pt_br|es_es)$")

    @model_validator(mode="after")
    def _require_one_field(self) -> "UpdateMeRequest":
        """Prevent accidental empty updates by requiring one changed field."""
        if self.name is None and self.phone_number is None and self.utc_setting is None and self.language is None:
            raise ValueError("At least one field is required")
        return self

class RegisterRequest(BaseModel):
    """Registration payload."""
    email: str = Field(min_length=3, max_length=255)
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=1, max_length=255)
