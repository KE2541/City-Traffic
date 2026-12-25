from datetime import datetime, timedelta, timezone
from fastapi import Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import get_current_user
from app.models import Subscription, User

GRACE_DAYS = 3
FREE_CITY = "Mombasa"  # basic overview city; Nairobi is premium-only

def is_entitled(db: Session, user: User) -> bool:
    if user.is_admin:
        return True
    sub = db.query(Subscription).filter_by(user_id=user.id).first()
    if not sub or sub.status not in ("trialing", "active", "past_due"):
        return False
    end = sub.current_period_end or sub.trial_ends_at
    if not end:
        return False
    if end.tzinfo is None:
        end = end.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) <= end + timedelta(days=GRACE_DAYS)

def require_premium(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> User:
    if not is_entitled(db, user):
        raise HTTPException(status_code=402, detail="Premium required. Upgrade to unlock this feature.")
    return user
