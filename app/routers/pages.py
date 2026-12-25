from fastapi import APIRouter, Depends, Request
from fastapi.responses import RedirectResponse

from app.admin_auth import get_current_admin
from app.dependencies import get_current_user, get_optional_current_user
from app.models import User

from app.templating import templates
from app.utils import safe_next_path

router = APIRouter(include_in_schema=False)


@router.get("/")
def index(user: User | None = Depends(get_optional_current_user)):
    target = "/dashboard" if user else "/login"
    return RedirectResponse(target, status_code=303)


@router.get("/login")
def login_page(request: Request, next: str = "", reset: int = 0, user: User | None = Depends(get_optional_current_user)):
    if user:
        return RedirectResponse("/dashboard", status_code=303)
    return templates.TemplateResponse(
        request,
        "login.html",
        {"user": None, "error": None, "form": None, "next": safe_next_path(next) if next else "", "message": "Password reset successful. Please log in." if reset else None},
    )


@router.get("/signup")
def signup_page(request: Request, next: str = "", user: User | None = Depends(get_optional_current_user)):
    if user:
        return RedirectResponse("/dashboard", status_code=303)
    return templates.TemplateResponse(
        request,
        "signup.html",
        {"user": None, "error": None, "form": None, "next": safe_next_path(next) if next else ""},
    )


@router.get("/forgot-password")
def forgot_password_page(request: Request, user: User | None = Depends(get_optional_current_user)):
    if user:
        return RedirectResponse("/dashboard", status_code=303)
    return templates.TemplateResponse(request, "forgot_password.html", {"user": None, "error": None, "message": None, "reset_link": None, "form": None})


@router.get("/reset-password")
def reset_password_page(request: Request, token: str = "", user: User | None = Depends(get_optional_current_user)):
    if user:
        return RedirectResponse("/dashboard", status_code=303)
    return templates.TemplateResponse(request, "reset_password.html", {"user": None, "error": None, "message": None, "token": token})


@router.get("/change-password")
def change_password_page(request: Request, user: User = Depends(get_current_user)):
    return templates.TemplateResponse(request, "change_password.html", {"user": user, "error": None, "message": None})


@router.get("/dashboard")
def dashboard(request: Request, reported: int = 0, incident_error: str = "", user: User = Depends(get_current_user)):
    return templates.TemplateResponse(
        request,
        "dashboard.html",
        {"user": user, "incident_reported": bool(reported), "incident_error": incident_error or None},
    )


@router.get("/admin")
def admin_panel(request: Request, user: User = Depends(get_current_admin)):
    return templates.TemplateResponse(request, "admin.html", {"user": user})

