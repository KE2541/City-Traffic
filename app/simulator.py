import random

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models import Route, TrafficStatus, TrafficUpdate

STATUS_WEIGHTS = [
    (TrafficStatus.CLEAR, 40),
    (TrafficStatus.SLOW, 40),
    (TrafficStatus.HEAVY, 20),
]

STATUS_PHRASES = {
    TrafficStatus.CLEAR: [
        "Traffic is flowing smoothly along {route}.",
        "Clear conditions reported on {route}.",
        "Light traffic on {route} — good time to travel.",
    ],
    TrafficStatus.SLOW: [
        "Slow-moving traffic reported on {route}.",
        "Traffic is building along {route}; expect minor delays.",
        "Bumper-to-bumper sections on {route}.",
    ],
    TrafficStatus.HEAVY: [
        "Heavy congestion on {route}; consider an alternate route.",
        "Long tailbacks reported along {route}.",
        "Traffic is at a standstill in parts of {route}.",
    ],
}


def _delay_for(status: TrafficStatus) -> int:
    if status is TrafficStatus.CLEAR:
        return random.randint(0, 3)
    if status is TrafficStatus.SLOW:
        return random.randint(5, 15)
    return random.randint(18, 40)


def simulate_traffic_once(db: Session, city: str | None = None) -> Route | None:
    query = select(Route)
    if city and city.strip().lower() not in {"all", ""}:
        query = query.where(func.lower(Route.city) == city.strip().lower())
    routes = db.scalars(query.order_by(Route.id)).all()
    if not routes:
        return None

    route = random.choice(routes)
    statuses, weights = zip(*STATUS_WEIGHTS)
    status = random.choices(statuses, weights=weights, k=1)[0]
    delay = _delay_for(status)
    base = max(5, round(route.distance_km * 1.6))

    db.add(
        TrafficUpdate(
            route_id=route.id,
            status=status,
            travel_time_minutes=base + delay,
            delay_minutes=delay,
            description=random.choice(STATUS_PHRASES[status]).format(route=route.name),
        )
    )
    db.commit()

    return db.scalar(
        select(Route)
        .options(selectinload(Route.updates))
        .where(Route.id == route.id)
    )
