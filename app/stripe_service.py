import hashlib, hmac, time
import httpx
from app.config import settings

def configured():
    return bool(settings.stripe_secret_key and settings.stripe_price_monthly and settings.stripe_price_yearly)

async def create_checkout(user, plan: str):
    price = settings.stripe_price_monthly if plan == "monthly" else settings.stripe_price_yearly
    data = {
        "mode": "subscription",
        "line_items[0][price]": price, "line_items[0][quantity]": "1",
        "client_reference_id": str(user.id), "customer_email": user.email,
        "success_url": f"{settings.frontend_base_url}/pricing?stripe=success",
        "cancel_url": f"{settings.frontend_base_url}/pricing?stripe=cancel",
        "metadata[user_id]": str(user.id), "metadata[plan]": plan,
        "subscription_data[metadata][user_id]": str(user.id),
        "subscription_data[metadata][plan]": plan,
    }
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.post("https://api.stripe.com/v1/checkout/sessions", data=data,
                         auth=(settings.stripe_secret_key, ""))
        r.raise_for_status(); return r.json()

def verify_webhook(payload: bytes, signature: str) -> bool:
    if not settings.stripe_webhook_secret or not signature:
        return False
    parts = dict(p.split("=", 1) for p in signature.split(",") if "=" in p)
    ts, sig = parts.get("t", ""), parts.get("v1", "")
    if not ts or abs(time.time() - int(ts)) > 300:
        return False
    expected = hmac.new(settings.stripe_webhook_secret.encode(),
                        f"{ts}.".encode() + payload, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, sig)
