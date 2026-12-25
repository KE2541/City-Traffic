import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# Configure settings BEFORE importing the app so pydantic-settings picks them up.
TEST_DB_PATH = (Path(tempfile.gettempdir()) / "test_traffic.db").as_posix()
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH}"
os.environ["SECRET_KEY"] = "test-secret-key-not-for-production-use"
os.environ["ALGORITHM"] = "HS256"
os.environ["COOKIE_SECURE"] = "false"
os.environ["ADMIN_API_KEY"] = "test-admin-key"
os.environ["ENVIRONMENT"] = "test"
os.environ["ADMIN_EMAIL"] = "admin@citytraffic.app"
os.environ["ADMIN_PASSWORD"] = "Admin1234!"
os.environ["CORS_ORIGINS"] = "*"

import pytest
from fastapi.testclient import TestClient

from sqlalchemy import event

from app.database import Base, engine

@event.listens_for(engine, "connect")
def _fast_test_sqlite(dbapi_connection, _record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=MEMORY")
    cursor.execute("PRAGMA synchronous=OFF")
    cursor.close()
from app.main import app


@pytest.fixture()
def client():
    """Provide a TestClient backed by a freshly seeded SQLite database."""
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def motorist_credentials():
    return {"full_name": "Test Motorist", "email": "motorist@example.com", "password": "Motorist123!"}


@pytest.fixture()
def admin_credentials():
    return {"email": "admin@citytraffic.app", "password": "Admin1234!"}


@pytest.fixture()
def auth_headers(client, motorist_credentials):
    response = client.post("/auth/signup", json=motorist_credentials)
    assert response.status_code == 201, response.text
    token = response.json()["data"]["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def admin_headers(client, admin_credentials):
    response = client.post("/auth/login", json=admin_credentials)
    assert response.status_code == 200, response.text
    token = response.json()["data"]["access_token"]
    return {"Authorization": f"Bearer {token}"}
