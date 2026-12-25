import base64, re, time
from datetime import datetime, timedelta, timezone
import httpx
from app.config import settings

_token = {"value": "", "expires": 0.0}

def base_url():
    return "https://api.safaricom.co.ke" if settings.mpesa_env == "production" else "https://sandbox.safaricom.co.ke"

def configured():
    return bool(settings.mpesa_consumer_key and settings.mpesa_consumer_secret and settings.mpesa_passkey and settings.mpesa_callback_url)

def normalize_phone(phone: str) -> str:
    p = re.sub(r"\D", "", phone or "")
    if p.startswith("0"): p = "254" + p[1:]
    elif p.startswith("7") or p.startswith("1"): p = "254" + p
    if not re.fullmatch(r"254[17]\d{8}", p):
        raise ValueError("Enter a valid Safaricom number, e.g. 0712345678")
    return p

def _timestamp():
    return datetime.now(timezone(timedelta(hours=3))).strftime("%Y%m%d%H%M%S")

def _password(ts):
    return base64.b64encode(f"{settings.mpesa_shortcode}{settings.mpesa_passkey}{ts}".encode()).decode()

async def access_token() -> str:
    if _token["value"] and time.time() < _token["expires"]:
        return _token["value"]
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.get(f"{base_url()}/oauth/v1/generate", params={"grant_type": "client_credentials"},
                        auth=(settings.mpesa_consumer_key, settings.mpesa_consumer_secret))
        r.raise_for_status(); data = r.json()
    _token["value"] = data["access_token"]
    _token["expires"] = time.time() + int(data.get("expires_in", 3599)) - 60
    return _token["value"]

async def stk_push(phone: str, amount_kes: int, account_ref: str):
    ts = _timestamp()
    body = {
        "BusinessShortCode": settings.mpesa_shortcode, "Password": _password(ts), "Timestamp": ts,
        "TransactionType": "CustomerPayBillOnline", "Amount": amount_kes,
        "PartyA": phone, "PartyB": settings.mpesa_shortcode, "PhoneNumber": phone,
        "CallBackURL": settings.mpesa_callback_url, "AccountReference": account_ref[:12],
        "TransactionDesc": "City Traffic subscription",
    }
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.post(f"{base_url()}/mpesa/stkpush/v1/processrequest", json=body,
                         headers={"Authorization": f"Bearer {await access_token()}"})
        r.raise_for_status(); return r.json()

async def stk_query(checkout_id: str):
    ts = _timestamp()
    body = {"BusinessShortCode": settings.mpesa_shortcode, "Password": _password(ts),
            "Timestamp": ts, "CheckoutRequestID": checkout_id}
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.post(f"{base_url()}/mpesa/stkpushquery/v1/query", json=body,
                         headers={"Authorization": f"Bearer {await access_token()}"})
        r.raise_for_status(); return r.json()
