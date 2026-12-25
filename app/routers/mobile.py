from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.database import get_db
from app.dependencies import get_current_user
from app.models import City, Incident, Route, User
from app.premium import FREE_CITY, is_entitled, require_premium
from app.schemas import CityOut, IncidentOut, RouteLiveOut
from app.serializers import incident_to_out, route_to_live

router = APIRouter(prefix="/api/mobile", tags=["mobile"])

APP_VERSION = "1.0.0"


@router.get("/config")
def mobile_config(_: User = Depends(get_current_user)):
    return {
        "app_version": APP_VERSION,
        "api_version": "1",
        "features": {
            "live_traffic": True,
            "incident_reports": True,
            "city_search": True,
            "route_search": True,
            "websocket": "/ws/traffic",
        },
        "refresh_interval_seconds": 30,
        "server_time": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/cities", response_model=list[CityOut])
def mobile_cities(
    search: str | None = Query(None, max_length=120),
    db: Session = Depends(get_db),
    _: User = Depends(require_premium),
):
    query = select(City)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.where(City.name.ilike(pattern) | City.country.ilike(pattern))
    cities = db.scalars(query.order_by(City.name)).all()
    return [CityOut.model_validate(city) for city in cities]


@router.get("/sync")
def mobile_sync(
    city: str | None = Query(None, max_length=80),
    search: str | None = Query(None, max_length=120),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    route_query = select(Route).options(selectinload(Route.updates))
    if not is_entitled(db, user):
        route_query = route_query.where(Route.city.ilike(FREE_CITY))
    if city and city.strip().lower() not in {"all", ""}:
        route_query = route_query.where(Route.city.ilike(city.strip()))
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        route_query = route_query.where(
            Route.name.ilike(pattern)
            | Route.city.ilike(pattern)
            | Route.start_point.ilike(pattern)
            | Route.end_point.ilike(pattern)
        )
    routes = db.scalars(route_query.order_by(Route.city, Route.name).limit(limit)).all()

    incident_query = select(Incident).options(joinedload(Incident.route)).where(Incident.created_at >= datetime.now(timezone.utc) - timedelta(hours=48))
    if city and city.strip().lower() not in {"all", ""}:
        incident_query = incident_query.where(
            Incident.route.has(Route.city.ilike(city.strip()))
        )
    incidents = db.scalars(incident_query.order_by(Incident.created_at.desc()).limit(limit)).unique().all()

    return {
        "synced_at": datetime.now(timezone.utc).isoformat(),
        "routes": [route_to_live(route) for route in routes],
        "incidents": [incident_to_out(i) for i in incidents] if is_entitled(db, user) else [],
    }
