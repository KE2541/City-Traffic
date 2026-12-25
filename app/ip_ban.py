from collections import defaultdict
from datetime import datetime, timedelta, timezone
from threading import Lock

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from app.config import settings

BAN_MESSAGE = "Too many failed login attempts. Please try again later."


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class LoginGuard:
    def __init__(self) -> None:
        self._failures: dict[str, list[datetime]] = defaultdict(list)
        self._bans: dict[str, datetime] = {}
        self._lock = Lock()

    @staticmethod
    def client_ip(request: Request) -> str:
        if settings.trust_proxy_headers:
            forwarded = request.headers.get("x-forwarded-for", "")
            candidate = forwarded.split(",")[0].strip() if forwarded else ""
            if candidate:
                return candidate
        if request.client and request.client.host:
            return request.client.host
        return "unknown"

    def ban_until(self, request: Request) -> datetime | None:
        ip = self.client_ip(request)
        now = _utcnow()
        with self._lock:
            until = self._bans.get(ip)
            if until is None:
                return None
            if until <= now:
                self._bans.pop(ip, None)
                self._failures.pop(ip, None)
                return None
            return until

    def retry_after(self, request: Request) -> int:
        until = self.ban_until(request)
        if until is None:
            return 1
        return max(1, int((until - _utcnow()).total_seconds()) + 1)

    def record_failure(self, request: Request) -> bool:
        if not settings.login_ban_enabled:
            return False
        ip = self.client_ip(request)
        now = _utcnow()
        window = timedelta(minutes=settings.login_ban_window_minutes)
        with self._lock:
            attempts = [stamp for stamp in self._failures[ip] if now - stamp < window]
            if len(attempts) + 1 >= settings.login_ban_threshold:
                self._bans[ip] = now + timedelta(
                    minutes=settings.login_ban_duration_minutes
                )
                self._failures.pop(ip, None)
                return True
            attempts.append(now)
            self._failures[ip] = attempts
            return False

    def record_success(self, request: Request) -> None:
        ip = self.client_ip(request)
        with self._lock:
            self._failures.pop(ip, None)

    def reset(self) -> None:
        with self._lock:
            self._failures.clear()
            self._bans.clear()


login_guard = LoginGuard()


class IPBanMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        if settings.login_ban_enabled and login_guard.ban_until(request) is not None:
            return JSONResponse(
                status_code=429,
                content={"detail": BAN_MESSAGE},
                headers={"Retry-After": str(login_guard.retry_after(request))},
            )
        return await call_next(request)
