from sqlalchemy import select

from app.database import SessionLocal
from app.models import City, Route


def test_demo_login_removed(client):
    response = client.post("/auth/login/demo")
    assert response.status_code == 404

    login_page = client.get("/login")
    assert login_page.status_code == 200
    assert "Use demo account" not in login_page.text


def test_search_finds_specific_nairobi_roads(client, auth_headers):
    for road in (
        "Langata",
        "Kiambu",
        "Jogoo",
        "Limuru",
        "Kangundo Road",
        "Juja Road",
        "Forest Road",
        "Eastern Bypass",
        "Northern Bypass",
        "Southern Bypass",
        "Moi Avenue",
        "Selassie Avenue",
        "Outer Ring Road",
    ):
        response = client.get(
            "/api/traffic/live",
            params={"search": road},
            headers=auth_headers,
        )
        assert response.status_code == 200, response.text
        body = response.json()["data"]
        assert body["total"] >= 1
        assert any(road.lower() in item["name"].lower() for item in body["items"]), road


def test_nairobi_routes_are_visible_and_linked_to_city(client, auth_headers):
    response = client.get(
        "/api/traffic/live",
        params={"city": "Nairobi", "limit": 100},
        headers=auth_headers,
    )
    assert response.status_code == 200, response.text
    body = response.json()["data"]
    names = {item["name"] for item in body["items"]}
    expected = {
        "Kangundo Road",
        "Juja Road",
        "Forest Road",
        "Eastern Bypass",
        "Northern Bypass",
        "Southern Bypass",
        "Moi Avenue",
        "Haile Selassie Avenue",
        "Outer Ring Road",
    }
    assert expected.issubset(names)
    assert all(item["city"] == "Nairobi" for item in body["items"])

    with SessionLocal() as db:
        nairobi = db.scalar(select(City).where(City.name == "Nairobi", City.country == "Kenya"))
        assert nairobi is not None
        linked = db.scalars(
            select(Route).where(Route.name.in_(expected), Route.city == "Nairobi")
        ).all()
        assert {route.name for route in linked} == expected
        assert all(route.city_id == nairobi.id for route in linked)


def test_city_filter_supports_cities_outside_kenya(client, auth_headers):
    response = client.get(
        "/api/traffic/live",
        params={"city": "London"},
        headers=auth_headers,
    )
    assert response.status_code == 200, response.text
    body = response.json()["data"]
    assert body["total"] >= 1
    assert all(item["city"] == "London" for item in body["items"])

    cities = client.get("/api/traffic/cities", headers=auth_headers)
    assert cities.status_code == 200
    names = {city["name"] for city in cities.json()["data"]}
    assert {"Nairobi", "London", "New York", "Tokyo"}.issubset(names)


def test_mobile_integration_endpoints(client, auth_headers):
    config = client.get("/api/mobile/config", headers=auth_headers)
    assert config.status_code == 200, config.text
    assert config.json()["data"]["features"]["websocket"] == "/ws/traffic"

    sync = client.get("/api/mobile/sync", headers=auth_headers)
    assert sync.status_code == 200, sync.text
    body = sync.json()["data"]
    assert "routes" in body and "incidents" in body
    assert body["routes"]


def test_admin_panel_requires_admin_role(client, auth_headers, admin_headers):
    denied = client.get("/admin", headers=auth_headers)
    assert denied.status_code == 403

    allowed = client.get("/admin", headers=admin_headers)
    assert allowed.status_code == 200, allowed.text
    assert "Traffic administration" in allowed.text


def test_admin_can_create_city_and_route_and_sync(client, admin_headers):
    city = client.post(
        "/api/admin/cities",
        json={
            "name": "Test City",
            "country": "Testland",
            "timezone": "UTC",
            "latitude": 0,
            "longitude": 0,
        },
        headers=admin_headers,
    )
    assert city.status_code == 201, city.text
    city_id = city.json()["data"]["id"]

    route = client.post(
        "/api/admin/routes",
        json={
            "name": "Test Boulevard",
            "city": "Test City",
            "city_id": city_id,
            "start_point": "North Gate",
            "end_point": "South Gate",
            "distance_km": 5.5,
        },
        headers=admin_headers,
    )
    assert route.status_code == 201, route.text

    found = client.get(
        "/api/traffic/live",
        params={"search": "Test Boulevard"},
        headers=admin_headers,
    )
    assert found.status_code == 200, found.text
    assert found.json()["data"]["total"] == 1
