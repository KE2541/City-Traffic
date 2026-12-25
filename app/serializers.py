from app.models import Incident, Route
from app.schemas import IncidentOut, RouteLiveOut


def route_to_live(route: Route) -> RouteLiveOut:
    latest = route.latest_update
    return RouteLiveOut(
        id=route.id,
        name=route.name,
        city=route.city,
        start_point=route.start_point,
        end_point=route.end_point,
        distance_km=route.distance_km,
        status=latest.status if latest else None,
        travel_time_minutes=latest.travel_time_minutes if latest else None,
        delay_minutes=latest.delay_minutes if latest else None,
        description=latest.description if latest else None,
        updated_at=latest.updated_at if latest else None,
    )


def incident_to_out(
    incident: Incident, route_name: str | None = None
) -> IncidentOut:
    name = route_name
    if name is None:
        name = incident.route.name if incident.route is not None else ""
    return IncidentOut(
        id=incident.id,
        route_id=incident.route_id,
        route_name=name,
        type=incident.type,
        status=incident.status,
        title=incident.title,
        description=incident.description,
        reported_by=incident.reported_by,
        created_at=incident.created_at,
    )
