def test_live_traffic_requires_authentication(client):
    response = client.get("/api/traffic/live")
    assert response.status_code == 401


def test_live_traffic_returns_seeded_routes(client, auth_headers):
    response = client.get("/api/traffic/live", headers=auth_headers)

    assert response.status_code == 200, response.text
    body = response.json()["data"]
    assert isinstance(body, dict)
    assert "items" in body
    assert body["total"] >= 1
    routes = body["items"]
    assert isinstance(routes, list)
    assert len(routes) >= 1

    route = routes[0]
    for field in (
        "id",
        "name",
        "city",
        "start_point",
        "end_point",
        "distance_km",
    ):
        assert field in route
    assert route["status"] in {"CLEAR", "SLOW", "HEAVY", None}


def test_live_traffic_works_with_session_cookie(client, admin_credentials):
    login = client.post("/auth/login", json=admin_credentials)
    assert login.status_code == 200, login.text

    response = client.get("/api/traffic/live")
    assert response.status_code == 200, response.text
    body = response.json()["data"]
    assert len(body["items"]) >= 1
    assert body["limit"] >= 1


def test_route_detail_returns_route(client, auth_headers):
    routes = client.get("/api/traffic/live", headers=auth_headers).json()["data"]["items"]
    route_id = routes[0]["id"]

    response = client.get(
        f"/api/traffic/route/{route_id}", headers=auth_headers
    )
    assert response.status_code == 200, response.text
    assert response.json()["data"]["id"] == route_id


def test_route_detail_missing_route_returns_404(client, auth_headers):
    response = client.get(
        "/api/traffic/route/999999", headers=auth_headers
    )
    assert response.status_code == 404


def test_route_detail_requires_authentication(client):
    response = client.get("/api/traffic/route/1")
    assert response.status_code == 401


def test_admin_simulate_requires_admin_key(client):
    response = client.post("/api/admin/simulate")
    assert response.status_code == 401


def test_admin_simulate_updates_traffic(client):
    response = client.post(
        "/api/admin/simulate", headers={"X-Admin-Key": "test-admin-key"}
    )
    assert response.status_code == 200, response.text
    body = response.json()["data"]
    assert body["status"] == "ok"
    assert body["route"]["id"] >= 1
