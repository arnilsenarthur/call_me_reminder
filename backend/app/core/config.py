"""
Centralized application configuration.

Settings are loaded from environment variables (and `.env` in the backend folder)
using pydantic-settings. The `settings` singleton is imported throughout the API.
"""

from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    """
    Typed settings contract for the backend.

    Fields are validated/coerced by Pydantic. Missing required env vars will
    raise at startup, which keeps failures obvious.
    """
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    app_name: str
    environment: str

    database_url: str

    cors_origins: str

    scheduler_poll_seconds: int
    reminder_max_attempts: int
    reminder_retry_backoff_seconds: int

    vapi_api_key: str | None = None
    vapi_phone_number_id: str | None = None
    vapi_assistant_id: str | None = None

    admin_email: str
    admin_password: str
    admin_name: str | None = None
    admin_phone_number: str | None = None

    user_email: str
    user_password: str
    user_name: str | None = None
    user_phone_number: str | None = None

    auth_access_token_ttl_minutes: int
    auth_secret_key: str

    def cors_origins_list(self) -> list[str]:
        """Parse the comma-separated CORS origins string into a list."""
        return [s.strip() for s in self.cors_origins.split(",") if s.strip()]

settings = Settings()
