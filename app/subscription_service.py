from datetime import datetime, timedelta, timezone
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models import Subscription, SubscriptionPlan, SubscriptionStatus, User

TRIAL_DAYS = 7
# amount_minor: KES 100 = 10000, USD 1 = 100
PRICES = {
    ("KE", "monthly"): ("KES", 10000),
    ("KE", "yearly"): ("KES", 120000),
    ("INTL", "monthly"): ("USD", 100),
    ("INTL", "yearly"): ("USD", 1200),
}

def price_for(country: str | None, plan: str):
    key = ("INTL" if country and country.upper() != "KE" else "KE", plan)
    return PRICES[key]

def get_or_create_trial(db: Session, user: User, country: str | None = None) -> Subscription:
    sub = db.scalar(select(Subscription).where(Subscription.user_id == user.id))
    if sub:
        return sub
    currency, amount = price_for(country, "monthly")
    now = datetime.now(timezone.utc)
    sub = Subscription(
        user_id=user.id, plan=SubscriptionPlan.MONTHLY,
        status=SubscriptionStatus.TRIALING, currency=currency,
        amount_minor=amount, country=(country or None),
        trial_ends_at=now + timedelta(days=TRIAL_DAYS),
        current_period_end=now + timedelta(days=TRIAL_DAYS),
    )
    db.add(sub); db.commit(); db.refresh(sub)
    return sub

def is_entitled(user: User, sub: Subscription | None) -> bool:
    if user.is_admin:
        return True
    if not sub or not sub.current_period_end:
        return False
    end = sub.current_period_end
    if end.tzinfo is None:
        end = end.replace(tzinfo=timezone.utc)
    return sub.status in (SubscriptionStatus.TRIALING, SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE) and end + timedelta(days=3) > datetime.now(timezone.utc)

def serialize(user: User, sub: Subscription) -> dict:
    end = sub.current_period_end
    if end and end.tzinfo is None:
        end = end.replace(tzinfo=timezone.utc)
    import math
    days_left = max(0, math.ceil((end - datetime.now(timezone.utc)).total_seconds() / 86400)) if end else 0
    return {
        "plan": sub.plan.value, "status": sub.status.value,
        "currency": sub.currency, "amount": sub.amount_minor / 100,
        "provider": sub.provider.value, "auto_renew": sub.auto_renew,
        "trial_ends_at": sub.trial_ends_at, "current_period_end": sub.current_period_end,
        "days_left": days_left, "is_entitled": is_entitled(user, sub),
        "is_admin": user.is_admin,
    }

from app.models import PaymentProvider

def activate(db: Session, user: User, *, provider: str, plan: str,
             country: str | None = None, phone: str | None = None,
             provider_customer_id: str | None = None,
             provider_subscription_id: str | None = None):
    sub = get_or_create_trial(db, user, country)
    currency, amount = price_for(country or sub.country, plan)
    now = datetime.now(timezone.utc)
    base = sub.current_period_end
    if base and base.tzinfo is None:
        base = base.replace(tzinfo=timezone.utc)
    start = base if base and base > now else now
    sub.plan = SubscriptionPlan(plan)
    sub.status = SubscriptionStatus.ACTIVE
    sub.currency, sub.amount_minor = currency, amount
    if country: sub.country = country.upper()
    if phone: sub.phone = phone
    sub.provider = PaymentProvider(provider)
    if provider_customer_id: sub.provider_customer_id = provider_customer_id
    if provider_subscription_id: sub.provider_subscription_id = provider_subscription_id
    sub.current_period_end = start + timedelta(days=365 if plan == "yearly" else 30)
    db.commit(); db.refresh(sub)
    return sub
