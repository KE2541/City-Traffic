from app.config import settings
from app.ip_ban import login_guard


def test_security_headers_on_api_and_html(client):
    api = client.get("/health")
    assert api.status_code == 200
    assert api.headers["content-security-policy"].startswith("default-src 'self'")
    assert api.headers["x-content-type-options"] == "nosniff"
    assert api.headers["x-frame-options"] == "DENY"
    assert api.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert api.headers["cross-origin-opener-policy"] == "same-origin"
    assert "camera=()" in api.headers["permissions-policy"]
    assert "strict-transport-security" not in api.headers

    page = client.get("/login")
    assert page.status_code == 200
    assert "frame-ancestors 'none'" in page.headers["content-security-policy"]
    assert "script-src 'self'" in page.headers["content-security-policy"]

    asset = client.get("/static/vendor/swagger-ui/swagger-ui.css")
    assert asset.status_code == 200
    assert asset.headers["x-content-type-options"] == "nosniff"


def test_hsts_enabled_when_configured(client, monkeypatch):
    monkeypatch.setattr(settings, "hsts_enabled", True)
    try:
        response = client.get("/health")
        assert response.headers["strict-transport-security"] == (
            f"max-age={settings.hsts_max_age_seconds}; includeSubDomains"
        )
        assert "upgrade-insecure-requests" in response.headers["content-security-policy"]
    finally:
        monkeypatch.setattr(settings, "hsts_enabled", False)


def test_repeated_failed_logins_ban_ip(client):
    login_guard.reset()
    payload = {"email": "admin@citytraffic.app", "password": "WrongPassword1!"}
    try:
        for _ in range(settings.login_ban_threshold):
            response = client.post("/auth/login", json=payload)
            assert response.status_code in (401, 429)

        banned = client.post("/auth/login", json=payload)
        assert banned.status_code == 429
        assert banned.headers["retry-after"].isdigit()
        assert "too many failed login attempts" in banned.json()["detail"].lower()

        other_route = client.get("/health")
        assert other_route.status_code == 429
        assert other_route.headers["x-content-type-options"] == "nosniff"
    finally:
        login_guard.reset()


def test_successful_login_clears_failed_attempts(client, admin_credentials):
    login_guard.reset()
    wrong = {"email": admin_credentials["email"], "password": "WrongPassword1!"}
    try:
        assert client.post("/auth/login", json=wrong).status_code == 401
        assert client.post("/auth/login", json=wrong).status_code == 401
        assert client.post("/auth/login", json=admin_credentials).status_code == 200
        assert client.post("/auth/login", json=wrong).status_code == 401
    finally:
        login_guard.reset()
