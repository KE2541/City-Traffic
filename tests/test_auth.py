def _signup_payload(**overrides):
    payload = {
        "full_name": "Test Driver",
        "email": "driver@example.com",
        "password": "StrongPass123!",
    }
    payload.update(overrides)
    return payload


def test_signup_json_creates_account(client):
    response = client.post("/auth/signup", json=_signup_payload())

    assert response.status_code == 201, response.text
    body = response.json()["data"]
    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert body["refresh_token"]
    assert body["user"]["email"] == "driver@example.com"
    assert body["user"]["full_name"] == "Test Driver"


def test_signup_rejects_duplicate_email(client):
    payload = _signup_payload(email="duplicate@example.com")
    first = client.post("/auth/signup", json=payload)
    assert first.status_code == 201, first.text

    second = client.post("/auth/signup", json=payload)
    assert second.status_code == 409
    assert "already exists" in second.json()["detail"].lower()


def test_signup_validates_short_password(client):
    response = client.post(
        "/auth/signup", json=_signup_payload(password="short")
    )
    assert response.status_code == 422
    assert response.json()["detail"]


def test_signup_rejects_mismatched_confirmation(client):
    payload = _signup_payload()
    payload["confirm_password"] = "DifferentPass123!"
    response = client.post("/auth/signup", json=payload)
    assert response.status_code == 422
    assert "match" in response.json()["detail"].lower()


def test_signup_form_redirects_to_dashboard(client):
    response = client.post(
        "/auth/signup",
        data=_signup_payload(email="formdriver@example.com"),
        follow_redirects=False,
    )
    assert response.status_code == 303
    assert response.headers["location"] == "/dashboard"
    assert "access_token" in response.cookies


def test_login_json_returns_tokens(client, admin_credentials):
    response = client.post("/auth/login", json=admin_credentials)

    assert response.status_code == 200, response.text
    body = response.json()["data"]
    assert body["user"]["email"] == admin_credentials["email"]
    assert body["access_token"]
    assert body["expires_in"] > 0


def test_login_rejects_wrong_password(client, admin_credentials):
    response = client.post(
        "/auth/login",
        json={"email": admin_credentials["email"], "password": "WrongPassword1!"},
    )
    assert response.status_code == 401
    assert "incorrect" in response.json()["detail"].lower()


def test_login_rejects_unknown_email(client):
    response = client.post(
        "/auth/login",
        json={"email": "nobody@example.com", "password": "Whatever123!"},
    )
    assert response.status_code == 401


def test_login_form_sets_cookie_and_redirects(client, admin_credentials):
    response = client.post(
        "/auth/login", data=admin_credentials, follow_redirects=False
    )
    assert response.status_code == 303
    assert response.headers["location"] == "/dashboard"
    assert "access_token" in response.cookies


def test_logout_clears_session(client, admin_credentials):
    assert client.post("/auth/login", json=admin_credentials).status_code == 200
    assert client.get("/auth/me").status_code == 200

    logout = client.post("/auth/logout", headers={"Accept": "application/json"})
    assert logout.status_code == 200
    assert client.get("/auth/me").status_code == 401
