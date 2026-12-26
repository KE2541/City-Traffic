import pytest
from pydantic import ValidationError

from app.config import Settings

STRONG = dict(
    secret_key="x" * 48,
    admin_api_key="y" * 32,
    admin_password="Str0ng-Admin-Pass!",
)

def test_production_rejects_defaults():
    with pytest.raises(ValidationError, match="Insecure production config"):
        Settings(environment="production", _env_file=None)

def test_production_accepts_strong_secrets():
    s = Settings(environment="production", _env_file=None, **STRONG)
    assert s.environment == "production"

def test_development_allows_defaults():
    assert Settings(environment="development", _env_file=None).environment == "development"
