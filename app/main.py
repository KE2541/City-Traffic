import logging
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import settings
from app.database import Base, SessionLocal, engine
from app.envelope import JSONEnvelopeMiddleware
from app.ip_ban import IPBanMiddleware
from app.routers import admin, auth, incidents, mobile, subscriptions, traffic
from app.security_headers import SecurityHeadersMiddleware
from app.seed import (
    ensure_admin_user,
    ensure_city_data,
    ensure_incident_data,
    ensure_traffic_data,
)
from app.templating import templates
from app.ws import router as ws_router

logger = logging.getLogger(__name__)

APP_DIR = Path(__file__).resolve().parent
STATIC_DIR = APP_DIR / "static"
DOCS_DIR = STATIC_DIR / "docs"

ERROR_TITLES = {
    400: "Bad request",
    403: "Access denied",
    404: "Page not found",
    422: "Check your input",
    500: "Something went wrong",
}

ERROR_MESSAGES = {
    400: "The request could not be understood. Please try again.",
    403: "You do not have permission to view this page.",
    404: "The page you are looking for does not exist or has moved.",
    422: "Some of the information provided is invalid.",
    500: "An unexpected error occurred. Please try again in a moment.",
}

FIELD_LABELS = {
    "full_name": "Full name",
    "email": "Email",
    "password": "Password",
    "confirm_password": "Confirm password",
    "route_id": "Route",
    "type": "Incident type",
    "title": "Title",
    "description": "Details",
}


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Alembic is the source of truth for schema migrations.
    # For local/dev convenience, create missing tables when migrations haven't been run yet.
    if settings.environment != "production":
        Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        ensure_admin_user(db)
        cities = ensure_city_data(db)
        ensure_traffic_data(db, cities)
        ensure_incident_data(db)
    yield


app = FastAPI(
    title=settings.app_name,
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    swagger_ui_oauth2_redirect_url=None,
)

_origins = [origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins or ["*"],
    allow_credentials="*" not in _origins,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(IPBanMiddleware)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(JSONEnvelopeMiddleware)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/docs", include_in_schema=False)
def swagger_docs():
    return FileResponse(DOCS_DIR / "index.html", media_type="text/html")


@app.get("/redoc", include_in_schema=False)
def redoc_docs():
    return FileResponse(DOCS_DIR / "redoc.html", media_type="text/html")


@app.get("/docs/oauth2-redirect", include_in_schema=False)
def swagger_oauth2_redirect():
    return FileResponse(DOCS_DIR / "oauth2-redirect.html", media_type="text/html")


app.include_router(auth.router)
app.include_router(subscriptions.router)
app.include_router(traffic.router)
app.include_router(incidents.router)
app.include_router(mobile.router)
app.include_router(admin.router)
app.include_router(ws_router)


@app.get("/health", include_in_schema=False)
def health():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except Exception:  # noqa: BLE001 - report unhealthy rather than crashing
        logger.exception("Database health check failed")
        return JSONResponse({"status": "unhealthy"}, status_code=503)
    return {"status": "ok"}


def _prefers_html(request: Request) -> bool:
    return "text/html" in request.headers.get("accept", "").lower()


def _is_api_request(request: Request) -> bool:
    return request.url.path.startswith("/api/")


def _wants_error_page(request: Request) -> bool:
    return (
        request.method == "GET"
        and not _is_api_request(request)
        and not request.url.path.startswith("/auth")
        and not request.url.path.startswith("/ws/")
        and _prefers_html(request)
    )


def _error_response(
    request: Request,
    status_code: int,
    detail,
    headers: dict[str, str] | None = None,
):
    if not _wants_error_page(request):
        return JSONResponse(
            status_code=status_code,
            content={"detail": detail},
            headers=headers,
        )

    message = detail if isinstance(detail, str) and detail else ERROR_MESSAGES.get(
        status_code, "An unexpected error occurred."
    )
    return templates.TemplateResponse(
        request,
        "error.html",
        {
            "user": None,
            "status_code": status_code,
            "title": ERROR_TITLES.get(status_code, "Something went wrong"),
            "message": message,
        },
        status_code=status_code,
        headers=headers,
    )


def _format_validation_error(exc: RequestValidationError) -> str:
    errors = exc.errors()
    if not errors:
        return "Invalid request."

    first = errors[0]
    location = first.get("loc") or ()
    field = str(location[-1]) if location else ""
    message = first.get("msg", "Invalid input.")
    if message.startswith("Value error, "):
        message = message[len("Value error, ") :]

    label = FIELD_LABELS.get(field)
    if label is None and field:
        label = field.replace("_", " ").title()
    return f"{label}: {message}" if label else message


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    wants_html = _prefers_html(request)
    if (
        exc.status_code == 401
        and request.method == "GET"
        and wants_html
        and not _is_api_request(request)
        and not request.url.path.startswith("/auth")
    ):
        target = request.url.path
        if request.url.query:
            target = f"{target}?{request.url.query}"
        return RedirectResponse(
            url=f"/login?next={quote(target, safe='')}",
            status_code=303,
        )
    return _error_response(request, exc.status_code, exc.detail, exc.headers)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    request: Request, exc: RequestValidationError
):
    return _error_response(request, 422, _format_validation_error(exc))


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception(
        "Unhandled error on %s %s", request.method, request.url.path, exc_info=exc
    )
    return _error_response(request, 500, None)


DIST_DIR = APP_DIR.parent / "frontend" / "dist"
if (DIST_DIR / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=str(DIST_DIR / "assets")), name="assets")

@app.get("/{path:path}", include_in_schema=False)
def spa(path: str):
    if path.startswith(("api/", "auth/", "static/", "docs", "redoc", "health", "ws")):
        return JSONResponse({"detail": "Not found"}, status_code=404)
    candidate = (DIST_DIR / path).resolve()
    if path and candidate.is_file() and DIST_DIR.resolve() in candidate.parents:
        return FileResponse(candidate)
    return FileResponse(DIST_DIR / "index.html", media_type="text/html")
