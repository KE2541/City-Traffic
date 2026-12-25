from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.dependencies import get_current_user
from app.models import City, Route, User
from app.premium import FREE_CITY, is_entitled, require_premium
from app.schemas import CityOut, PaginatedRoutesOut, RouteLiveOut
from app.serializers import route_to_live

router = APIRouter(prefix="/api/traffic", tags=["traffic"])

def _gate_city(db, user, city):
    if city and city.strip().lower() not in {"all", "", FREE_CITY.lower()} and not is_entitled(db, user):
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "Premium required for this city")


def _search_filter(search: str):
    terms = [term for term in search.replace(",", " ").split() if term]
    if not terms:
        return None
    conditions = []
    for term in terms:
        pattern = f"%{term}%"
        conditions.append(
            or_(
                Route.name.ilike(pattern),
                Route.city.ilike(pattern),
                Route.start_point.ilike(pattern),
                Route.end_point.ilike(pattern),
            )
        )
    return and_(*conditions)


@router.get("/live", response_model=PaginatedRoutesOut)
def live_traffic(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    city: str | None = Query(None, max_length=80),
    search: str | None = Query(None, max_length=120),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _gate_city(db, user, city)
    filters = []
    if not is_entitled(db, user):
        filters.append(func.lower(Route.city) == FREE_CITY.lower())
    if city and city.strip().lower() not in {"all", ""}:
        filters.append(func.lower(Route.city) == city.strip().lower())
    search_filter = _search_filter((search or "").strip())
    if search_filter is not None:
        filters.append(search_filter)

    query = select(Route)
    count_query = select(func.count()).select_from(Route)
    for condition in filters:
        query = query.where(condition)
        count_query = count_query.where(condition)

    total = db.scalar(count_query) or 0
    routes = db.scalars(
        query.options(selectinload(Route.updates))
        .order_by(Route.city.asc(), Route.name.asc(), Route.id.asc())
        .offset(offset)
        .limit(limit)
    ).all()
    return PaginatedRoutesOut(
        items=[route_to_live(route) for route in routes],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/cities", response_model=list[CityOut])
def city_options(
    search: str | None = Query(None, max_length=120),
    limit: int = Query(500, ge=1, le=500),
    db: Session = Depends(get_db),
    _: User = Depends(require_premium),
):
    query = select(City)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.where(
            or_(City.name.ilike(pattern), City.country.ilike(pattern))
        )
    cities = db.scalars(query.order_by(City.country.asc(), City.name.asc()).limit(limit)).all()
    return [CityOut.model_validate(city) for city in cities]


@router.get("/options")
def route_options(
    city: str | None = Query(None, max_length=80),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _gate_city(db, user, city)
    query = select(Route)
    if not is_entitled(db, user):
        query = query.where(func.lower(Route.city) == FREE_CITY.lower())
    if city and city.strip().lower() not in {"all", ""}:
        query = query.where(func.lower(Route.city) == city.strip().lower())
    routes = db.scalars(query.order_by(Route.name.asc(), Route.id.asc())).all()
    return [{"id": r.id, "name": r.name, "city": r.city} for r in routes]


@router.get("/route/{route_id}", response_model=RouteLiveOut)
def route_detail(
    route_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_premium),
):
    route = db.scalar(
        select(Route)
        .options(selectinload(Route.updates))
        .where(Route.id == route_id)
    )
    if route is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Route not found.")
    return route_to_live(route)


@router.get("/health")
def api_health(_: User = Depends(get_current_user)):
    return {"status": "ok", "features": ["search", "cities", "realtime", "incidents"]}
