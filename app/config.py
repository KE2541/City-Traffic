from functools import lru_cache
from pathlib import Path

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "City Traffic Updates"
    environment: str = "development"
    app_base_url: str = "http://127.0.0.1:8000"

    secret_key: str = "dev-insecure-secret-change-me"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7
    password_reset_token_expire_minutes: int = 30
    cookie_secure: bool = False
    cors_origins: str = "*"

    security_headers_enabled: bool = True
    hsts_enabled: bool = False
    hsts_max_age_seconds: int = 31536000
    login_ban_enabled: bool = True
    login_ban_threshold: int = 10
    login_ban_window_minutes: int = 10
    login_ban_duration_minutes: int = 30
    trust_proxy_headers: bool = False

    database_url: str = f"sqlite:///{(BASE_DIR / 'traffic.db').as_posix()}"

    admin_email: str = "admin@citytraffic.app"
    admin_password: str = "Admin1234!"

    admin_api_key: str = "dev-admin-key-change-me"
    traffic_simulation_interval_seconds: int = 60

    frontend_base_url: str = "http://127.0.0.1:5173"

    # M-Pesa Daraja
    mpesa_env: str = "sandbox"
    mpesa_consumer_key: str = ""
    mpesa_consumer_secret: str = ""
    mpesa_shortcode: str = "174379"
    mpesa_passkey: str = ""
    mpesa_callback_url: str = ""
    mpesa_callback_secret: str = ""

    # Stripe
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    stripe_price_monthly: str = ""
    stripe_price_yearly: str = ""

    # PayPal
    paypal_env: str = "sandbox"
    paypal_client_id: str = ""
    paypal_client_secret: str = ""
    paypal_webhook_id: str = ""
    paypal_plan_monthly: str = ""
    paypal_plan_yearly: str = ""

    @field_validator("database_url")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        url = value.strip()
        if url.startswith("postgres://"):
            url = "postgresql+psycopg://" + url[len("postgres://") :]
        elif url.startswith("postgresql://") and "+" not in url.split("://", 1)[0]:
            url = "postgresql+psycopg://" + url[len("postgresql://") :]
        if url.startswith("sqlite") and "sqlite:///" in url and ":memory:" not in url:
            return url
        return url

    @model_validator(mode="after")
    def reject_insecure_production(self):
        if self.environment.lower() != "production":
            return self
        weak = ("change-me", "dev-", "insecure")
        problems = []
        for name in ("secret_key", "admin_api_key", "admin_password"):
            value = getattr(self, name)
            if any(w in value.lower() for w in weak) or value == "Admin1234!":
                problems.append(f"{name} is a known default")
        if len(self.secret_key) < 32:
            problems.append("secret_key must be at least 32 characters")
        if len(self.admin_password) < 12:
            problems.append("admin_password must be at least 12 characters")
        if problems:
            raise ValueError("Insecure production config: " + "; ".join(problems))
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
