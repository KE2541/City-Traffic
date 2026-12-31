import json
import re
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import get_current_user
from app import mpesa_service, paypal_service
from app.config import settings
from app.models import Payment, PaymentProvider, User
from app.subscription_service import activate, get_or_create_trial, price_for, serialize

router = APIRouter(prefix="/api/subscription", tags=["subscription"])

@router.get("/plans")
def plans(country: str = "KE"):
    if country.upper() == "KE":
        return {"country": "KE", "currency": "KES", "trial_days": 7,
                "plans": [{"plan": "monthly", "amount": 100}, {"plan": "yearly", "amount": 1200}],
                "providers": ["mpesa"]}
    return {"country": country.upper(), "currency": "USD", "trial_days": 7,
            "plans": [{"plan": "monthly", "amount": 1}, {"plan": "yearly", "amount": 12}],
            "providers": ["paypal"]}

@router.get("/me")
def me(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    sub = get_or_create_trial(db, current_user)
    return serialize(current_user, sub)

class MpesaStkIn(BaseModel):
    phone: str
    plan: str = "monthly"

@router.post("/mpesa/stk")
async def mpesa_stk(body: MpesaStkIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if body.plan not in ("monthly", "yearly"):
        raise HTTPException(422, "Invalid plan")
    if not mpesa_service.configured():
        raise HTTPException(503, "M-Pesa is not configured yet")
    try:
        phone = mpesa_service.normalize_phone(body.phone)
    except ValueError as e:
        raise HTTPException(422, str(e))
    currency, amount_minor = price_for("KE", body.plan)
    try:
        result = await mpesa_service.stk_push(phone, amount_minor // 100, f"CT{current_user.id}")
    except Exception:
        raise HTTPException(502, "Could not reach M-Pesa, try again")
    checkout = result.get("CheckoutRequestID")
    if not checkout:
        raise HTTPException(502, result.get("errorMessage") or "M-Pesa request failed")
    db.add(Payment(user_id=current_user.id, provider=PaymentProvider.MPESA,
                   provider_tx_id=checkout, amount_minor=amount_minor, currency=currency,
                   status="pending", raw_payload=json.dumps({"plan": body.plan, "phone": phone})))
    db.commit()
    return {"checkout_request_id": checkout, "message": "Check your phone and enter M-Pesa PIN"}

def _complete_mpesa(db, payment, receipt=None):
    if payment.status == "success":
        return
    meta = json.loads(payment.raw_payload or "{}")
    payment.status = "success"
    if receipt:
        meta["receipt"] = receipt
        payment.raw_payload = json.dumps(meta)
    db.commit()
    user = db.get(User, payment.user_id)
    activate(db, user, provider="mpesa", plan=meta.get("plan", "monthly"),
             country="KE", phone=meta.get("phone"), provider_subscription_id=receipt)

@router.get("/mpesa/status/{checkout_id}")
async def mpesa_status(checkout_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    payment = db.scalar(select(Payment).where(Payment.provider_tx_id == checkout_id, Payment.user_id == current_user.id))
    if not payment:
        raise HTTPException(404, "Payment not found")
    if payment.status == "pending" and mpesa_service.configured():
        try:
            result = await mpesa_service.stk_query(checkout_id)
            code = str(result.get("ResultCode", ""))
            if code == "0":
                _complete_mpesa(db, payment)
            elif code in ("1", "1032", "1037", "2001"):
                payment.status = "failed"; db.commit()
        except Exception:
            pass
    sub = get_or_create_trial(db, current_user)
    return {"payment_status": payment.status, "subscription": serialize(current_user, sub)}

@router.post("/mpesa/callback/{secret}")
async def mpesa_callback(secret: str, request: Request, db: Session = Depends(get_db)):
    if not settings.mpesa_callback_secret or secret != settings.mpesa_callback_secret:
        raise HTTPException(403, "Forbidden")
    body = await request.json()
    cb = (body.get("Body") or {}).get("stkCallback") or {}
    checkout = cb.get("CheckoutRequestID")
    payment = db.scalar(select(Payment).where(Payment.provider_tx_id == checkout)) if checkout else None
    if payment and payment.status == "pending":
        if str(cb.get("ResultCode")) == "0":
            items = {i.get("Name"): i.get("Value") for i in ((cb.get("CallbackMetadata") or {}).get("Item") or [])}
            if float(items.get("Amount") or 0) * 100 >= payment.amount_minor:
                _complete_mpesa(db, payment, receipt=items.get("MpesaReceiptNumber"))
            else:
                payment.status = "failed"; db.commit()
        else:
            payment.status = "failed"; db.commit()
    return {"ResultCode": 0, "ResultDesc": "Accepted"}



class MpesaManualIn(BaseModel):
    code: str
    plan: str = "monthly"

@router.post("/mpesa/manual")
def mpesa_manual(body: MpesaManualIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if body.plan not in ("monthly", "yearly"):
        raise HTTPException(422, "Invalid plan")
    code = body.code.strip().upper()
    if not re.fullmatch(r"[A-Z0-9]{10}", code):
        raise HTTPException(422, "Enter the 10-character M-PESA confirmation code from your SMS")
    tx_id = f"MANUAL-{code}"
    existing = db.scalar(select(Payment).where(Payment.provider_tx_id == tx_id))
    if existing:
        raise HTTPException(409, "This M-PESA code has already been submitted")
    currency, amount_minor = price_for("KE", body.plan)
    payment = Payment(user_id=current_user.id, provider=PaymentProvider.MPESA,
                      provider_tx_id=tx_id, amount_minor=amount_minor, currency=currency,
                      status="pending_verification",
                      raw_payload=json.dumps({"plan": body.plan, "method": "manual_paybill",
                                              "paybill": "222111", "account": "058000030621",
                                              "receipt": code}))
    db.add(payment); db.commit(); db.refresh(payment)
    return {"payment_id": payment.id, "payment_status": payment.status,
            "message": "Payment submitted. We will verify it and activate Premium."}

@router.get("/mpesa/manual/latest")
def mpesa_manual_latest(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    payment = db.scalar(select(Payment).where(
        Payment.user_id == current_user.id,
        Payment.provider_tx_id.like("MANUAL-%")).order_by(Payment.id.desc()))
    if not payment:
        return {"payment_status": None}
    meta = json.loads(payment.raw_payload or "{}")
    return {"payment_id": payment.id, "payment_status": payment.status,
            "code": meta.get("receipt"), "plan": meta.get("plan")}

class PaypalIn(BaseModel):
    plan: str = "monthly"

def _complete_paypal(db, payment):
    if payment.status == "success":
        return
    meta = json.loads(payment.raw_payload or "{}")
    payment.status = "success"; db.commit()
    user = db.get(User, payment.user_id)
    activate(db, user, provider="paypal", plan=meta.get("plan","monthly"),
             country="INTL", provider_subscription_id=payment.provider_tx_id)

@router.post("/paypal/subscribe")
async def paypal_subscribe(body: PaypalIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if body.plan not in ("monthly","yearly"):
        raise HTTPException(422, "Invalid plan")
    if not paypal_service.configured():
        raise HTTPException(503, "PayPal is not configured yet")
    try:
        result = await paypal_service.create_subscription(current_user, body.plan)
    except Exception:
        raise HTTPException(502, "Could not reach PayPal, try again")
    approval = next((l["href"] for l in result.get("links",[]) if l.get("rel")=="approve"), None)
    if not approval:
        raise HTTPException(502, "PayPal request failed")
    currency, amount_minor = price_for("INTL", body.plan)
    db.add(Payment(user_id=current_user.id, provider=PaymentProvider.PAYPAL,
                   provider_tx_id=result["id"], amount_minor=amount_minor, currency=currency,
                   status="pending", raw_payload=json.dumps({"plan": body.plan})))
    db.commit()
    return {"subscription_id": result["id"], "approval_url": approval}

@router.get("/paypal/latest")
async def paypal_latest(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    payment = db.scalar(select(Payment).where(Payment.provider==PaymentProvider.PAYPAL,
        Payment.user_id==current_user.id).order_by(Payment.id.desc()))
    return {"subscription_id": payment.provider_tx_id if payment else None}

@router.get("/paypal/status/{sub_id}")
async def paypal_status(sub_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    payment = db.scalar(select(Payment).where(Payment.provider_tx_id==sub_id, Payment.user_id==current_user.id))
    if not payment:
        raise HTTPException(404, "Payment not found")
    if payment.status == "pending":
        try:
            result = await paypal_service.get_subscription(sub_id)
            if result.get("status") == "ACTIVE":
                _complete_paypal(db, payment)
            elif result.get("status") in ("CANCELLED","EXPIRED","SUSPENDED"):
                payment.status="failed"; db.commit()
        except Exception:
            pass
    sub = get_or_create_trial(db, current_user)
    return {"payment_status": payment.status, "subscription": serialize(current_user, sub)}

@router.post("/paypal/webhook")
async def paypal_webhook(request: Request, db: Session = Depends(get_db)):
    event = await request.json()
    if not await paypal_service.verify_webhook(request.headers, event):
        raise HTTPException(403, "Forbidden")
    resource = event.get("resource") or {}
    sub_id = resource.get("id") if event.get("event_type","").startswith("BILLING.SUBSCRIPTION") else resource.get("billing_agreement_id")
    payment = db.scalar(select(Payment).where(Payment.provider_tx_id==sub_id)) if sub_id else None
    if payment and event.get("event_type") in ("BILLING.SUBSCRIPTION.ACTIVATED","PAYMENT.SALE.COMPLETED"):
        _complete_paypal(db, payment)
    return {"ok": True}
