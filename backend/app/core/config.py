from functools import lru_cache
from pathlib import Path
import os
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")
    app_name: str = "SabiBudget API"
    app_env: str = "development"
    api_v1_prefix: str = "/api/v1"
    database_url: str = "postgresql+asyncpg://sabibudget:sabibudget@db:5432/sabibudget"
    secret_key: str = "CHANGE_ME_TO_A_RANDOM_64_CHAR_SECRET_BEFORE_DEPLOYMENT"
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    verification_token_hours: int = 24
    password_reset_token_minutes: int = 30
    cors_origins: str = "http://localhost:3000"
    upload_dir: Path = Path("./private_uploads")
    max_upload_mb: int = 8
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str | None = None
    smtp_use_tls: bool = True
    frontend_base_url: str = "http://localhost:3000"
    redis_url: str | None = None
    plus_monthly_price_ngn: int = 999
    privy_app_id: str | None = None
    privy_verification_key: str | None = None
    admin_emails: str = ""

    @property
    def admin_email_list(self) -> set[str]:
        return {item.strip().casefold() for item in self.admin_emails.split(",") if item.strip()}

    @field_validator("secret_key")
    @classmethod
    def validate_secret(cls, value: str) -> str:
        if len(value) < 32 or value.startswith("CHANGE_ME"):
            if os.getenv("APP_ENV", "development") == "production":
                raise ValueError("SECRET_KEY must be a randomly generated value of at least 32 characters.")
        return value

    @property
    def privy_auth_enabled(self) -> bool:
        return bool(self.privy_app_id and self.privy_verification_key)

    @property
    def allowed_origins(self) -> list[str]:
        return [item.strip() for item in self.cors_origins.split(",") if item.strip()]

@lru_cache
def get_settings() -> Settings:
    return Settings()

settings = get_settings()
