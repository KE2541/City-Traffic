def test_admin_and_incident_changes_are_broadcast(client, admin_headers):
    token = admin_headers["Authorization"].removeprefix("Bearer ")
    routes = client.get("/api/traffic/live", headers=admin_headers).json()["data"]["items"]
    route_id = routes[0]["id"]

    with client.websocket_connect(f"/ws/traffic?token={token}") as ws:
        assert ws.receive_json()["type"] == "connected"

        city = client.post(
            "/api/admin/cities",
            json={"name": "Socket City", "country": "Testland", "timezone": "UTC",
                  "latitude": 0, "longitude": 0},
            headers=admin_headers,
        )
        assert city.status_code == 201, city.text
        message = ws.receive_json()
        assert message["type"] == "city.created"
        assert message["city_data"]["name"] == "Socket City"

        city_id = city.json()["data"]["id"]
        deleted_city = client.delete(
            f"/api/admin/cities/{city_id}", headers=admin_headers
        )
        assert deleted_city.status_code == 204, deleted_city.text
        message = ws.receive_json()
        assert message["type"] == "city.deleted"
        assert message["city_data"]["id"] == city_id

        incident = client.post(
            "/api/incidents",
            json={"route_id": route_id, "type": "ACCIDENT",
                  "title": "Socket test crash", "description": ""},
            headers=admin_headers,
        )
        assert incident.status_code == 201, incident.text
        incident_id = incident.json()["data"]["id"]
        message = ws.receive_json()
        assert message["type"] == "incident.created"
        assert message["incident"]["id"] == incident_id

        updated = client.patch(
            f"/api/admin/incidents/{incident_id}",
            json={"status": "RESOLVED"},
            headers=admin_headers,
        )
        assert updated.status_code == 200, updated.text
        message = ws.receive_json()
        assert message["type"] == "incident.updated"
        assert message["incident"]["status"] == "RESOLVED"

        deleted = client.delete(
            f"/api/admin/incidents/{incident_id}", headers=admin_headers
        )
        assert deleted.status_code == 204, deleted.text
        message = ws.receive_json()
        assert message["type"] == "incident.deleted"
        assert message["incident"]["id"] == incident_id

        deleted_route = client.delete(
            f"/api/admin/routes/{route_id}", headers=admin_headers
        )
        assert deleted_route.status_code == 204, deleted_route.text
        message = ws.receive_json()
        assert message["type"] == "route.deleted"
        assert message["route"]["id"] == route_id
