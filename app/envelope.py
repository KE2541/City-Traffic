import json

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

SUCCESS_MESSAGE = "Success"
ERROR_MESSAGE = "Request failed"


def _replace_body(response: Response, content: bytes, content_type: str) -> Response:
    replaced = Response(content=content, status_code=response.status_code)
    replaced.raw_headers = [
        (name, value)
        for name, value in response.raw_headers
        if name.lower() not in {b"content-length", b"content-type"}
    ]
    replaced.raw_headers.extend(
        [
            (b"content-length", str(len(content)).encode("ascii")),
            (b"content-type", content_type.encode("latin-1")),
        ]
    )
    return replaced


class JSONEnvelopeMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)
        if request.url.path == "/openapi.json":
            return response
        if response.status_code == 204 or "application/json" not in response.headers.get(
            "content-type", ""
        ):
            return response

        body = b"".join([chunk async for chunk in response.body_iterator])
        try:
            payload = json.loads(body)
        except (ValueError, UnicodeDecodeError):
            return _replace_body(response, body, response.headers.get("content-type", "text/plain"))

        success = response.status_code < 400
        detail = None
        if success:
            if isinstance(payload, dict) and set(payload) == {"detail"}:
                message = str(payload["detail"])
                data = None
            else:
                data = payload
                message = SUCCESS_MESSAGE
        else:
            detail = payload.get("detail") if isinstance(payload, dict) else None
            message = str(detail) if detail else ERROR_MESSAGE
            data = None

        content = {"success": success, "data": data, "message": message}
        if not success and detail is not None:
            content["detail"] = detail

        serialized = json.dumps(content, separators=(",", ":")).encode("utf-8")
        return _replace_body(response, serialized, "application/json")
