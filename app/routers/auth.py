from datetime import timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse, RedirectResponse, Response
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.dependencies import get_current_user
from app.ip_ban import BAN_MESSAGE, login_guard
from app.models import PasswordResetToken, User, utcnow
from app.schemas import (
    ForgotPasswordRequest,
    PasswordChangeRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserCreate,
    UserLogin,
    UserOut,
)
from app.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    generate_password_reset_token,
    hash_password,
    hash_password_reset_token,
    verify_password,
)
from app.subscription_service import get_or_create_trial
from app.templating import templates

from app.utils import safe_next_path

router = APIRouter(prefix="/auth", tags=["auth"])

ACCESS_COOKIE = "access_token"
REFRESH_COOKIE = "refresh_token"
REFRESH_COOKIE_PATH = "/auth"

DUMMY_PASSWORD_HASH = hash_password("not-a-real-password")


def _set_auth_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    response.set_cookie(
        ACCESS_COOKIE,
        access_token,
        max_age=settings.access_token_expire_minutes * 60,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path="/",
    )
    response.set_cookie(
        REFRESH_COOKIE,
        refresh_token,
        max_age=settings.refresh_token_expire_days * 24 * 60 * 60,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path=REFRESH_COOKIE_PATH,
    )


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path=REFRESH_COOKIE_PATH)


def _issue_tokens(user: User) -> tuple[str, str]:
    return create_access_token(user.id), create_refresh_token(user.id)


def _token_payload(user: User, access_token: str, refresh_token: str) -> dict[str, Any]:
    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=settings.access_token_expire_minutes * 60,
        user=UserOut.model_validate(user),
    ).model_dump(mode="json")


def _auth_json_response(user: User, status_code: int = 200) -> JSONResponse:
    access_token, refresh_token = _issue_tokens(user)
    response = JSONResponse(
        _token_payload(user, access_token, refresh_token),
        status_code=status_code,
    )
    _set_auth_cookies(response, access_token, refresh_token)
    return response


def _auth_redirect_response(user: User, target: str) -> RedirectResponse:
    access_token, refresh_token = _issue_tokens(user)
    response = RedirectResponse(target, status_code=status.HTTP_303_SEE_OTHER)
    _set_auth_cookies(response, access_token, refresh_token)
    return response


def _wants_json(request: Request) -> bool:
    content_type = request.headers.get("content-type", "").lower()
    if content_type.startswith("application/json"):
        return True
    accept = request.headers.get("accept", "").lower()
    return "application/json" in accept and "text/html" not in accept


async def _read_payload(request: Request) -> tuple[dict[str, Any], bool]:
    content_type = request.headers.get("content-type", "").lower()
    if content_type.startswith("application/json"):
        try:
            body = await request.json()
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid JSON body.") from exc
        if not isinstance(body, dict):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Request body must be a JSON object.")
        return body, True
    form = await request.form()
    return {key: value for key, value in form.items() if isinstance(value, str)}, False


def _validation_message(exc: ValidationError) -> str:
    first = exc.errors()[0]
    location = first.get("loc") or ()
    field = str(location[-1]) if location else ""
    error_type = first.get("type", "")
    message = first.get("msg", "Invalid input.")
    labels = {
        "email": "Email",
        "password": "Password",
        "full_name": "Full name",
        "current_password": "Current password",
        "new_password": "New password",
        "confirm_password": "Confirm password",
        "token": "Reset token",
    }
    if field == "email":
        return "Please enter a valid email address."
    if field in {"password", "new_password", "confirm_password", "current_password"}:
        if error_type == "missing":
            return f"{labels.get(field, field)} is required."
        return "Password must be 8-72 characters."
    if field == "full_name":
        return "Please enter your full name (at least 2 characters)."
    if error_type == "missing":
        return f"{labels.get(field, field.title() or 'This field')} is required."
    if message.startswith("Value error, "):
        return message[len("Value error, ") :]
    return message


def _login_error(
    request: Request,
    message: str,
    form: dict[str, Any],
    next_url: str,
    status_code: int = status.HTTP_401_UNAUTHORIZED,
    headers: dict[str, str] | None = None,
):
    return templates.TemplateResponse(
        request,
        "login.html",
        {"user": None, "error": message, "form": form, "next": next_url},
        status_code=status_code,
        headers=headers,
    )


def _login_failure(
    request: Request,
    message: str,
    data: dict[str, Any],
    next_url: str,
    is_json: bool,
):
    if login_guard.record_failure(request):
        retry_after = str(login_guard.retry_after(request))
        if is_json:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=BAN_MESSAGE,
                headers={"Retry-After": retry_after},
            )
        return _login_error(
            request,
            BAN_MESSAGE,
            data,
            next_url,
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            headers={"Retry-After": retry_after},
        )
    if is_json:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=message)
    return _login_error(request, message, data, next_url)


def _signup_error(request: Request, message: str, form: dict[str, Any], next_url: str, status_code: int = status.HTTP_400_BAD_REQUEST):
    return templates.TemplateResponse(
        request,
        "signup.html",
        {"user": None, "error": message, "form": form, "next": next_url},
        status_code=status_code,
    )


def _password_message_response(request: Request, template: str, *, error: str | None = None, message: str | None = None, status_code: int = 200, **ctx):
    return templates.TemplateResponse(
        request,
        template,
        {"user": ctx.pop("user", None), "error": error, "message": message, **ctx},
        status_code=status_code,
    )


def _issue_password_reset(user: User, db: Session) -> str:
    now = utcnow()
    active_tokens = db.scalars(
        select(PasswordResetToken).where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.expires_at > now,
        )
    ).all()
    for token in active_tokens:
        token.used_at = now

    raw_token = generate_password_reset_token()
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=hash_password_reset_token(raw_token),
            expires_at=now + timedelta(minutes=settings.password_reset_token_expire_minutes),
        )
    )
    db.commit()
    return raw_token


def _password_reset_link(request: Request, token: str) -> str:
    base = str(settings.app_base_url).rstrip("/") if settings.app_base_url else str(request.base_url).rstrip("/")
    return f"{base}/reset-password?token={token}"


@router.post("/signup", status_code=status.HTTP_201_CREATED)
async def signup(request: Request, db: Session = Depends(get_db)):
    data, is_json = await _read_payload(request)
    next_url = safe_next_path(str(data.get("next") or ""))

    confirm = data.get("confirm_password")
    if confirm is not None and str(confirm) != str(data.get("password", "")):
        if is_json:
            raise HTTPException(status_code=422, detail="Passwords do not match.")
        return _signup_error(request, "Passwords do not match.", data, next_url)

    try:
        payload = UserCreate(**data)
    except ValidationError as exc:
        message = _validation_message(exc)
        if is_json:
            raise HTTPException(status_code=422, detail=message) from exc
        return _signup_error(request, message, data, next_url)

    existing = db.scalar(select(User).where(User.email == payload.email))
    if existing is not None:
        message = "An account with this email already exists."
        if is_json:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=message)
        return _signup_error(request, message, data, next_url, status_code=status.HTTP_409_CONFLICT)

    user = User(
        full_name=payload.full_name,
        email=payload.email,
        hashed_password=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    get_or_create_trial(db, user)

    if is_json:
        return _auth_json_response(user, status_code=status.HTTP_201_CREATED)
    return _auth_redirect_response(user, next_url)


@router.post("/login")
async def login(request: Request, db: Session = Depends(get_db)):
    data, is_json = await _read_payload(request)
    next_url = safe_next_path(str(data.get("next") or ""))

    try:
        payload = UserLogin(**data)
    except ValidationError as exc:
        message = _validation_message(exc)
        if is_json:
            raise HTTPException(status_code=422, detail=message) from exc
        return _login_error(request, message, data, next_url)

    user = db.scalar(select(User).where(User.email == payload.email))
    if user is None:
        verify_password(payload.password, DUMMY_PASSWORD_HASH)
        return _login_failure(
            request, "Incorrect email or password.", data, next_url, is_json
        )

    if not verify_password(payload.password, user.hashed_password):
        return _login_failure(
            request, "Incorrect email or password.", data, next_url, is_json
        )


    if not user.is_active:
        message = "This account has been disabled."
        if is_json:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=message)
        return _login_error(request, message, data, next_url)

    login_guard.record_success(request)
    if is_json:
        return _auth_json_response(user)
    return _auth_redirect_response(user, next_url)


@router.get("/me", response_model=UserOut)
def read_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.post("/change-password")
async def change_password(request: Request, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    data, is_json = await _read_payload(request)
    try:
        payload = PasswordChangeRequest(**data)
    except ValidationError as exc:
        message = _validation_message(exc)
        if is_json:
            raise HTTPException(status_code=422, detail=message) from exc
        return _password_message_response(request, "change_password.html", user=current_user, error=message, status_code=422)

    if payload.new_password != payload.confirm_password:
        message = "New passwords do not match."
        if is_json:
            raise HTTPException(status_code=422, detail=message)
        return _password_message_response(request, "change_password.html", user=current_user, error=message, status_code=422)
    if not verify_password(payload.current_password, current_user.hashed_password):
        message = "Current password is incorrect."
        if is_json:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=message)
        return _password_message_response(request, "change_password.html", user=current_user, error=message, status_code=401)
    if verify_password(payload.new_password, current_user.hashed_password):
        message = "New password must be different from your current password."
        if is_json:
            raise HTTPException(status_code=422, detail=message)
        return _password_message_response(request, "change_password.html", user=current_user, error=message, status_code=422)

    current_user.hashed_password = hash_password(payload.new_password)
    db.add(current_user)
    db.commit()

    if is_json:
        return JSONResponse({"detail": "Password changed successfully."})
    return _password_message_response(request, "change_password.html", user=current_user, message="Password changed successfully.")


@router.post("/forgot-password")
async def forgot_password(request: Request, db: Session = Depends(get_db)):
    data, is_json = await _read_payload(request)
    try:
        payload = ForgotPasswordRequest(**data)
    except ValidationError as exc:
        message = _validation_message(exc)
        if is_json:
            raise HTTPException(status_code=422, detail=message) from exc
        return _password_message_response(request, "forgot_password.html", error=message, status_code=422, form=data)

    user = db.scalar(select(User).where(User.email == payload.email))
    reset_link = None
    if user and user.is_active:
        raw_token = _issue_password_reset(user, db)
        reset_link = _password_reset_link(request, raw_token)
        # No email service is configured in this project; log the link for local/dev use.
        print(f"[password-reset] {user.email}: {reset_link}")

    generic_message = "If an account exists for that email, a password reset link has been generated."
    if is_json:
        body: dict[str, Any] = {"detail": generic_message}
        if reset_link and settings.environment != "production":
            body["reset_link"] = reset_link
        return JSONResponse(body)

    return _password_message_response(
        request,
        "forgot_password.html",
        message=generic_message,
        reset_link=reset_link if settings.environment != "production" else None,
        form={"email": payload.email},
    )


@router.post("/reset-password")
async def reset_password(request: Request, db: Session = Depends(get_db)):
    data, is_json = await _read_payload(request)
    try:
        payload = ResetPasswordRequest(**data)
    except ValidationError as exc:
        message = _validation_message(exc)
        if is_json:
            raise HTTPException(status_code=422, detail=message) from exc
        return _password_message_response(request, "reset_password.html", error=message, status_code=422, token=str(data.get("token") or ""))

    if payload.new_password != payload.confirm_password:
        message = "Passwords do not match."
        if is_json:
            raise HTTPException(status_code=422, detail=message)
        return _password_message_response(request, "reset_password.html", error=message, status_code=422, token=payload.token)

    token_hash = hash_password_reset_token(payload.token)
    token_row = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash))
    now = utcnow()
    if token_row is None or token_row.is_used or token_row.is_expired(now):
        message = "This reset link is invalid or has expired."
        if is_json:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=message)
        return _password_message_response(request, "reset_password.html", error=message, status_code=400, token="")

    user = db.get(User, token_row.user_id)
    if user is None or not user.is_active:
        message = "This reset link is invalid or has expired."
        if is_json:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=message)
        return _password_message_response(request, "reset_password.html", error=message, status_code=400, token="")

    user.hashed_password = hash_password(payload.new_password)
    token_row.used_at = now
    # Invalidate other active tokens for this user.
    active_tokens = db.scalars(
        select(PasswordResetToken).where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.expires_at > now,
        )
    ).all()
    for active in active_tokens:
        active.used_at = now
    db.add(user)
    db.add(token_row)
    db.commit()

    if is_json:
        return JSONResponse({"detail": "Password reset successfully. You can now log in."})
    return RedirectResponse("/login?reset=1", status_code=status.HTTP_303_SEE_OTHER)


@router.post("/logout")
async def logout(request: Request):
    wants_json = _wants_json(request)
    if wants_json:
        response = JSONResponse({"detail": "Logged out successfully."})
    else:
        response = RedirectResponse("/login", status_code=status.HTTP_303_SEE_OTHER)
    _clear_auth_cookies(response)
    return response


@router.post("/refresh")
async def refresh(request: Request, db: Session = Depends(get_db)):
    refresh_token = request.cookies.get(REFRESH_COOKIE)
    content_type = request.headers.get("content-type", "").lower()

    if content_type.startswith("application/json"):
        try:
            body = await request.json()
        except Exception:  # noqa: BLE001
            body = {}
        if isinstance(body, dict) and body.get("refresh_token"):
            refresh_token = str(body["refresh_token"])

    if not refresh_token:
        response = JSONResponse({"detail": "No refresh token provided."}, status_code=status.HTTP_401_UNAUTHORIZED)
        _clear_auth_cookies(response)
        return response

    try:
        payload = decode_token(refresh_token, expected_type="refresh")
        user_id = int(payload.get("sub", ""))
    except (HTTPException, TypeError, ValueError):
        response = JSONResponse(
            {"detail": "Invalid or expired refresh token. Please log in again."},
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
        _clear_auth_cookies(response)
        return response

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        response = JSONResponse(
            {"detail": "This account is unavailable. Please log in again."},
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
        _clear_auth_cookies(response)
        return response

    access_token, new_refresh_token = _issue_tokens(user)
    response = JSONResponse(_token_payload(user, access_token, new_refresh_token))
    _set_auth_cookies(response, access_token, new_refresh_token)
    return response
