from fastapi.testclient import TestClient

from app.main import app


def test_docs_use_local_assets(client: TestClient):
    response = client.get("/docs")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert "cdn.jsdelivr.net" not in response.text
    assert "fastapi.tiangolo.com" not in response.text
    assert "/static/vendor/swagger-ui/swagger-ui-bundle.js" in response.text
    assert "/static/vendor/swagger-ui/swagger-ui.css" in response.text
    assert "/static/docs/swagger-init.js" in response.text
    assert "<script>" not in response.text
    assert "script-src 'self'" in response.headers["content-security-policy"]

    for path in (
        "/static/vendor/swagger-ui/swagger-ui-bundle.js",
        "/static/vendor/swagger-ui/swagger-ui.css",
        "/static/vendor/swagger-ui/swagger-ui-standalone-preset.js",
        "/static/vendor/swagger-ui/favicon-32x32.png",
        "/static/docs/swagger-init.js",
    ):
        asset = client.get(path)
        assert asset.status_code == 200, path


def test_redoc_and_oauth2_redirect_use_local_assets(client: TestClient):
    redoc = client.get("/redoc")
    assert redoc.status_code == 200
    assert "cdn.jsdelivr.net" not in redoc.text
    assert "/static/vendor/redoc/redoc.standalone.js" in redoc.text

    redirect = client.get("/docs/oauth2-redirect")
    assert redirect.status_code == 200
    assert "/static/vendor/swagger-ui/oauth2-redirect.js" in redirect.text

    assert client.get("/static/vendor/redoc/redoc.standalone.js").status_code == 200
    assert client.get("/static/vendor/swagger-ui/oauth2-redirect.js").status_code == 200


def test_openapi_schema_is_raw_for_docs(client: TestClient):
    response = client.get("/openapi.json")
    assert response.status_code == 200
    payload = response.json()
    assert payload["openapi"].startswith("3.")
    assert "paths" in payload
    assert "success" not in payload
    assert "script-src 'self'" in response.headers["content-security-policy"]
    assert app.openapi_url == "/openapi.json"
