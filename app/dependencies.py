from fastapi import Depends, HTTPException, Request, WebSocket, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.security import AUTH_ERROR_HEADERS, decode_token


def extract_access_token(request: Request) -> str | None:
    authorization = request.headers.get("authorization", "")
    if authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
        if token:
            return token
    return request.cookies.get("access_token")


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    credentials_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Not authenticated.",
        headers=AUTH_ERROR_HEADERS,
    )

    token = extract_access_token(request)
    if not token:
        raise credentials_error

    payload = decode_token(token, expected_type="access")

    try:
        user_id = int(payload.get("sub", ""))
    except (TypeError, ValueError) as exc:
        raise credentials_error from exc

    user = db.get(User, user_id)
    if user is None:
        raise credentials_error
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been disabled.",
        )
    return user


def get_optional_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User | None:
    token = extract_access_token(request)
    if not token:
        return None
    try:
        payload = decode_token(token, expected_type="access")
        user_id = int(payload.get("sub", ""))
    except (HTTPException, TypeError, ValueError):
        return None

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        return None
    return user


def get_user_from_access_token(token: str | None, db: Session) -> User | None:
    if not token:
        return None
    try:
        payload = decode_token(token, expected_type="access")
        user_id = int(payload.get("sub", ""))
    except (HTTPException, TypeError, ValueError):
        return None

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        return None
    return user


def authenticate_websocket(websocket: WebSocket, db: Session) -> User | None:
    token = websocket.cookies.get("access_token")
    if not token:
        token = websocket.query_params.get("token")
    return get_user_from_access_token(token, db)
