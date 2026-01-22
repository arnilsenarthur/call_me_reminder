from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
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
        return [s.strip() for s in self.cors_origins.split(",") if s.strip()]

settings = Settings()
