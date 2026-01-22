from pydantic import BaseModel, Field, model_validator

class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=255)

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"

class MeResponse(BaseModel):
    id: str
    email: str
    user_type: str
    name: str | None = None
    phone_number: str | None = None

class UpdateMeRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    phone_number: str | None = Field(default=None, min_length=8, max_length=32, pattern=r"^\+\d{10,15}$")

    @model_validator(mode="after")
    def _require_one_field(self) -> "UpdateMeRequest":
        if self.name is None and self.phone_number is None:
            raise ValueError("At least one field is required")
        return self

class RegisterRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=1, max_length=255)
