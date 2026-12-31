import asyncio, types
from app import paypal_service as pp

class FakeResp:
    def raise_for_status(self): pass
    def json(self): return {"access_token": "t", "id": "I-TEST", "links": []}

class FakeClient:
    captured = {}
    def __init__(self, *a, **k): pass
    async def __aenter__(self): return self
    async def __aexit__(self, *a): pass
    async def post(self, url, **k):
        FakeClient.captured[url] = k
        return FakeResp()

def test_create_subscription_omits_subscriber_email(monkeypatch):
    monkeypatch.setattr(pp.httpx, "AsyncClient", FakeClient)
    user = types.SimpleNamespace(id=7, email="not-a-paypal@example.com")
    asyncio.run(pp.create_subscription(user, "monthly"))
    payload = FakeClient.captured[pp.BASE + "/v1/billing/subscriptions"]["json"]
    assert "subscriber" not in payload
    assert payload["custom_id"] == "7"
