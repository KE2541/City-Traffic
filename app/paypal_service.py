import httpx
from app.config import settings

BASE = "https://api-m.sandbox.paypal.com" if settings.paypal_env != "live" else "https://api-m.paypal.com"

def configured():
    return bool(settings.paypal_client_id and settings.paypal_client_secret
                and settings.paypal_plan_monthly and settings.paypal_plan_yearly)

async def _token(c):
    r = await c.post(f"{BASE}/v1/oauth2/token", data={"grant_type": "client_credentials"},
                     auth=(settings.paypal_client_id, settings.paypal_client_secret))
    r.raise_for_status(); return r.json()["access_token"]

async def create_subscription(user, plan: str):
    plan_id = settings.paypal_plan_monthly if plan == "monthly" else settings.paypal_plan_yearly
    async with httpx.AsyncClient(timeout=30) as c:
        token = await _token(c)
        r = await c.post(f"{BASE}/v1/billing/subscriptions",
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            json={"plan_id": plan_id, "custom_id": str(user.id),
                  "subscriber": {"email_address": user.email},
                  "application_context": {
                      "brand_name": "City Traffic Updates",
                      "return_url": f"{settings.frontend_base_url}/pricing?paypal=success",
                      "cancel_url": f"{settings.frontend_base_url}/pricing?paypal=cancel"}})
        r.raise_for_status(); return r.json()

async def verify_webhook(headers, event) -> bool:
    if not settings.paypal_webhook_id:
        return False
    async with httpx.AsyncClient(timeout=30) as c:
        token = await _token(c)
        r = await c.post(f"{BASE}/v1/notifications/verify-webhook-signature",
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            json={"auth_algo": headers.get("paypal-auth-algo"),
                  "cert_url": headers.get("paypal-cert-url"),
                  "transmission_id": headers.get("paypal-transmission-id"),
                  "transmission_sig": headers.get("paypal-transmission-sig"),
                  "transmission_time": headers.get("paypal-transmission-time"),
                  "webhook_id": settings.paypal_webhook_id, "webhook_event": event})
        return r.status_code == 200 and r.json().get("verification_status") == "SUCCESS"

async def get_subscription(sub_id: str):
    async with httpx.AsyncClient(timeout=30) as c:
        token = await _token(c)
        r = await c.get(f"{BASE}/v1/billing/subscriptions/{sub_id}",
                        headers={"Authorization": f"Bearer {token}"})
        r.raise_for_status(); return r.json()
