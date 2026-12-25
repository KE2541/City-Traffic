import asyncio
import json
from urllib.parse import urlsplit

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.config import settings
from app.database import SessionLocal
from app.dependencies import authenticate_websocket
from app.models import Route
from app.schemas import CityOut, IncidentOut, RouteLiveOut
from app.serializers import route_to_live

router = APIRouter()


class ConnectionManager:
    def __init__(self) -> None:
        self._connections: dict[WebSocket, str | None] = {}

    async def connect(self, websocket: WebSocket, city: str | None = None) -> None:
        await websocket.accept()
        self._connections[websocket] = city

    def disconnect(self, websocket: WebSocket) -> None:
        self._connections.pop(websocket, None)

    def set_city(self, websocket: WebSocket, city: str | None) -> None:
        if websocket in self._connections:
            self._connections[websocket] = city

    async def broadcast(self, payload: dict, city: str | None = None) -> None:
        for websocket, subscribed_city in list(self._connections.items()):
            if subscribed_city and city and subscribed_city.lower() != city.lower():
                continue
            try:
                await websocket.send_json(payload)
            except Exception:  # noqa: BLE001 - drop dead connections silently
                self.disconnect(websocket)


manager = ConnectionManager()


def _route_payload(route: Route | RouteLiveOut) -> dict:
    if isinstance(route, RouteLiveOut):
        return route.model_dump(mode="json")
    return route_to_live(route).model_dump(mode="json")


async def broadcast_traffic(route: Route) -> None:
    payload = _route_payload(route)
    await manager.broadcast(
        {"type": "traffic.updated", "route": payload, "city": route.city},
        city=route.city,
    )


async def broadcast_route(route: Route, event: str) -> None:
    payload = _route_payload(route)
    await manager.broadcast(
        {"type": event, "route": payload, "city": route.city},
        city=route.city,
    )


async def broadcast_incident(
    incident: IncidentOut, city: str | None = None, event: str = "incident.updated"
) -> None:
    await manager.broadcast(
        {
            "type": event,
            "incident": incident.model_dump(mode="json"),
            "city": city,
        },
        city=city,
    )


async def broadcast_city(city: CityOut, event: str = "city.created") -> None:
    # No city filter: every client needs the new city in its filter list.
    await manager.broadcast(
        {"type": event, "city_data": city.model_dump(mode="json"), "city": city.name}
    )

def _origin_allowed(websocket: WebSocket) -> bool:
    origin = websocket.headers.get("origin")
    if not origin:
        return True

    allowed = {
        item.strip().rstrip("/")
        for item in settings.cors_origins.split(",")
        if item.strip()
    }
    if "*" in allowed:
        return True

    normalized_origin = origin.rstrip("/")
    if normalized_origin in allowed:
        return True

    parsed_origin = urlsplit(normalized_origin)
    scheme_and_host = f"{parsed_origin.scheme}://{parsed_origin.netloc}"
    if scheme_and_host in allowed:
        return True

    host = websocket.headers.get("host", "")
    return parsed_origin.netloc == host


@router.websocket("/ws/traffic")
async def traffic_socket(websocket: WebSocket) -> None:
    if not _origin_allowed(websocket):
        await websocket.accept()
        await websocket.close(code=1008, reason="Origin not allowed.")
        return

    db = SessionLocal()
    try:
        user = authenticate_websocket(websocket, db)
        if user is None:
            await websocket.accept()
            await websocket.close(code=1008, reason="Not authenticated.")
            return

        city = websocket.query_params.get("city")
        await manager.connect(websocket, city=city)
        await websocket.send_json(
            {
                "type": "connected",
                "user": {"id": user.id, "full_name": user.full_name},
                "city": city,
            }
        )

        try:
            while True:
                message = await websocket.receive_text()
                if message.strip().lower() == "ping":
                    await websocket.send_json({"type": "pong"})
                    continue
                try:
                    payload = json.loads(message)
                except (TypeError, ValueError):
                    continue
                if not isinstance(payload, dict):
                    continue
                if payload.get("type") == "ping":
                    await websocket.send_json({"type": "pong"})
                elif payload.get("type") == "subscribe":
                    requested_city = payload.get("city")
                    manager.set_city(
                        websocket,
                        requested_city if isinstance(requested_city, str) else None,
                    )
                    await websocket.send_json(
                        {"type": "subscribed", "city": requested_city}
                    )
        except WebSocketDisconnect:
            pass
        finally:
            manager.disconnect(websocket)
    finally:
        db.close()
