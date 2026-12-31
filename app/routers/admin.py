import hmac
import json
from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.admin_auth import get_current_admin
from app.config import settings
from app.database import get_db
from app.models import (
    City,
    Incident,
    IncidentStatus,
    IncidentType,
    Payment,
    Route,
    TrafficStatus,
    TrafficUpdate,
    User,
    utcnow,
)
from app.schemas import (
    CityOut,
    IncidentOut,
    IncidentStatusUpdate,
    RouteCreate,
    RouteLiveOut,
    RouteUpdate,
    TrafficUpdateCreate,
    UserOut,
)
from app.serializers import incident_to_out, route_to_live
from app.simulator import simulate_traffic_once
from app.ws import broadcast_city, broadcast_incident, broadcast_route, broadcast_traffic

router = APIRouter(prefix="/api/admin", tags=["admin"])


def require_admin_key(x_admin_key: str | None = Header(default=None)) -> None:
    expected = settings.admin_api_key
    if not expected or not x_admin_key or not hmac.compare_digest(x_admin_key, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid admin key.",
        )


class UserAdminUpdate(BaseModel):
    is_active: bool | None = None
    is_admin: bool | None = None


class CityCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=120)
    country: str = Field(min_length=2, max_length=120)
    timezone: str = Field(min_length=3, max_length=80)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)

    @field_validator("name", "country", "timezone")
    @classmethod
    def normalize(cls, value: str) -> str:
        return " ".join(value.split())


@router.get("/stats")
def admin_stats(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    return {
        "users": db.scalar(select(func.count()).select_from(User)) or 0,
        "cities": db.scalar(select(func.count()).select_from(City)) or 0,
        "routes": db.scalar(select(func.count()).select_from(Route)) or 0,
        "traffic_updates": db.scalar(select(func.count()).select_from(TrafficUpdate)) or 0,
        "incidents": db.scalar(select(func.count()).select_from(Incident)) or 0,
        "open_incidents": db.scalar(
            select(func.count()).select_from(Incident).where(Incident.status == IncidentStatus.OPEN)
        ) or 0,
    }


@router.get("/users", response_model=list[UserOut])
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    return db.scalars(select(User).order_by(User.id)).all()


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserAdminUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    if user.id == admin.id and (payload.is_active is False or payload.is_admin is False):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot disable or demote your own admin account.",
        )
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.is_admin is not None:
        user.is_admin = payload.is_admin
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.get("/cities", response_model=list[CityOut])
def list_admin_cities(
    search: str | None = Query(None, max_length=120),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    query = select(City)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.where(City.name.ilike(pattern) | City.country.ilike(pattern))
    return db.scalars(query.order_by(City.country, City.name)).all()


@router.post("/cities", status_code=status.HTTP_201_CREATED, response_model=CityOut)
async def create_city(
    payload: CityCreate,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    city = City(**payload.model_dump())
    db.add(city)
    db.commit()
    db.refresh(city)
    await broadcast_city(CityOut.model_validate(city))
    return city


@router.delete("/cities/{city_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_city(
    city_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    city = db.get(City, city_id)
    if city is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="City not found.")
    out = CityOut.model_validate(city)
    db.delete(city)
    db.commit()
    await broadcast_city(out, "city.deleted")
    return JSONResponse(status_code=status.HTTP_204_NO_CONTENT, content={})


@router.get("/routes", response_model=list[RouteLiveOut])
def list_admin_routes(
    city: str | None = Query(None, max_length=80),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    query = select(Route).options(selectinload(Route.updates))
    if city and city.strip().lower() not in {"all", ""}:
        query = query.where(func.lower(Route.city) == city.strip().lower())
    routes = db.scalars(query.order_by(Route.city, Route.name)).all()
    return [route_to_live(route) for route in routes]


@router.post("/routes", status_code=status.HTTP_201_CREATED, response_model=RouteLiveOut)
async def create_route(
    payload: RouteCreate,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    if payload.city_id is not None and db.get(City, payload.city_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="City not found.")
    existing = db.scalar(
        select(Route).where(func.lower(Route.name) == payload.name.lower(), func.lower(Route.city) == payload.city.lower())
    )
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A route with that name already exists in this city.")
    route = Route(**payload.model_dump())
    db.add(route)
    db.commit()
    db.refresh(route)
    route = db.scalar(select(Route).options(selectinload(Route.updates)).where(Route.id == route.id))
    out = route_to_live(route)
    await broadcast_route(out, "route.created")
    return out


@router.patch("/routes/{route_id}", response_model=RouteLiveOut)
async def update_route(
    route_id: int,
    payload: RouteUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    route = db.get(Route, route_id)
    if route is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Route not found.")
    if payload.city_id is not None and db.get(City, payload.city_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="City not found.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(route, field, value)
    db.add(route)
    db.commit()
    route = db.scalar(select(Route).options(selectinload(Route.updates)).where(Route.id == route.id))
    out = route_to_live(route)
    await broadcast_route(out, "route.updated")
    return out


@router.delete("/routes/{route_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_route(
    route_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    route = db.get(Route, route_id)
    if route is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Route not found.")
    out = route_to_live(route)
    db.delete(route)
    db.commit()
    await broadcast_route(out, "route.deleted")
    return JSONResponse(status_code=status.HTTP_204_NO_CONTENT, content={})


@router.post("/traffic-updates", status_code=status.HTTP_201_CREATED, response_model=RouteLiveOut)
async def create_traffic_update(
    payload: TrafficUpdateCreate,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    route = db.scalar(
        select(Route).options(selectinload(Route.updates)).where(Route.id == payload.route_id)
    )
    if route is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Route not found.")
    route.updates.insert(
        0,
        TrafficUpdate(
            route_id=route.id,
            status=payload.status,
            travel_time_minutes=payload.travel_time_minutes,
            delay_minutes=payload.delay_minutes,
            description=payload.description,
            updated_at=utcnow(),
        ),
    )
    db.add(route)
    db.commit()
    db.refresh(route)
    route = db.scalar(select(Route).options(selectinload(Route.updates)).where(Route.id == route.id))
    out = route_to_live(route)
    await broadcast_traffic(route)
    return out


@router.get("/incidents", response_model=list[IncidentOut])
def list_admin_incidents(
    status_filter: IncidentStatus | None = Query(None, alias="status"),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    query = select(Incident).options(joinedload(Incident.route))
    if status_filter:
        query = query.where(Incident.status == status_filter)
    incidents = db.scalars(query.order_by(Incident.created_at.desc())).unique().all()
    return [incident_to_out(incident) for incident in incidents]


@router.patch("/incidents/{incident_id}", response_model=IncidentOut)
async def update_incident_status(
    incident_id: int,
    payload: IncidentStatusUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    incident = db.scalar(
        select(Incident).options(joinedload(Incident.route)).where(Incident.id == incident_id)
    )
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found.")
    incident.status = payload.status
    db.add(incident)
    db.commit()
    db.refresh(incident)
    out = incident_to_out(incident)
    await broadcast_incident(out, city=incident.route.city if incident.route else None)
    return out


@router.delete("/incidents/{incident_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_incident(
    incident_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    incident = db.scalar(
        select(Incident).options(joinedload(Incident.route)).where(Incident.id == incident_id)
    )
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found.")
    out = incident_to_out(incident)
    city = incident.route.city if incident.route else None
    db.delete(incident)
    db.commit()
    await broadcast_incident(out, city=city, event="incident.deleted")
    return JSONResponse(status_code=status.HTTP_204_NO_CONTENT, content={})


@router.post("/simulate")
async def simulate(
    city: str | None = Query(None, max_length=80),
    db: Session = Depends(get_db),
    _: None = Depends(require_admin_key),
):
    route = simulate_traffic_once(db, city)
    if route is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No routes available to simulate.",
        )

    await broadcast_traffic(route)
    return {
        "status": "ok",
        "route": route_to_live(route).model_dump(mode="json"),
    }


@router.post("/simulate/session")
async def simulate_session(
    city: str | None = Query(None, max_length=80),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    route = simulate_traffic_once(db, city)
    if route is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No routes available to simulate.",
        )
    await broadcast_traffic(route)
    return {
        "status": "ok",
        "route": route_to_live(route).model_dump(mode="json"),
    }


@router.get("/manual-payments")
def list_manual_payments(db: Session = Depends(get_db), _: User = Depends(get_current_admin)):
    rows = db.scalars(select(Payment).where(
        Payment.provider_tx_id.like("MANUAL-%")).order_by(Payment.id.desc())).all()
    out = []
    for pay in rows:
        user = db.get(User, pay.user_id)
        meta = json.loads(pay.raw_payload or "{}")
        out.append({"id": pay.id, "user_id": pay.user_id,
                    "email": user.email if user else None,
                    "name": user.full_name if user else None,
                    "code": meta.get("receipt"), "plan": meta.get("plan"),
                    "amount": pay.amount_minor // 100, "currency": pay.currency,
                    "status": pay.status, "created_at": pay.created_at.isoformat()})
    return out

@router.post("/manual-payments/{payment_id}/verify")
def verify_manual_payment(payment_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_admin)):
    from app.routers.subscriptions import _complete_mpesa
    payment = db.get(Payment, payment_id)
    if not payment or not payment.provider_tx_id.startswith("MANUAL-"):
        raise HTTPException(404, "Manual payment not found")
    if payment.status == "success":
        return {"status": "success", "message": "Already verified"}
    if payment.status != "pending_verification":
        raise HTTPException(409, f"Cannot verify a payment with status {payment.status}")
    meta = json.loads(payment.raw_payload or "{}")
    _complete_mpesa(db, payment, receipt=meta.get("receipt"))
    return {"status": "success", "message": "Payment verified. Premium activated."}

@router.post("/manual-payments/{payment_id}/reject")
def reject_manual_payment(payment_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_admin)):
    payment = db.get(Payment, payment_id)
    if not payment or not payment.provider_tx_id.startswith("MANUAL-"):
        raise HTTPException(404, "Manual payment not found")
    if payment.status != "pending_verification":
        raise HTTPException(409, f"Cannot reject a payment with status {payment.status}")
    payment.status = "failed"; db.commit()
    return {"status": "failed", "message": "Payment rejected"}
