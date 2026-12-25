from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import get_current_user
from app.models import Incident, IncidentStatus, Route, User
from app.schemas import IncidentCreate, IncidentOut, PaginatedIncidentsOut
from app.serializers import incident_to_out
from app.ws import broadcast_incident

router = APIRouter(prefix="/api/incidents", tags=["incidents"])

FIELD_LABELS = {"route_id": "Route", "type": "Incident type", "title": "Title", "description": "Details"}


def _error_redirect(message: str) -> RedirectResponse:
    return RedirectResponse(f"/dashboard?incident_error={quote(message, safe='')}#incidents", status_code=status.HTTP_303_SEE_OTHER)


def _validation_message(exc: ValidationError) -> str:
    first = exc.errors()[0]
    location = first.get("loc") or ()
    field = str(location[-1]) if location else ""
    error_type = first.get("type", "")
    message = first.get("msg", "Invalid input.")
    if error_type == "missing":
        return f"{FIELD_LABELS.get(field, field.title() or 'This field')} is required."
    if field == "route_id":
        return "Please choose a route for this incident."
    if field == "type":
        return "Please choose a valid incident type."
    if field == "title":
        if error_type == "string_too_long":
            return "Title must be 160 characters or fewer."
        return "Please describe the incident in at least 4 characters."
    if field == "description":
        return "Details must be 500 characters or fewer."
    if message.startswith("Value error, "):
        return message[len("Value error, ") :]
    return message


async def _read_payload(request: Request) -> tuple[dict[str, Any], bool]:
    content_type = request.headers.get("content-type", "").lower()
    if content_type.startswith("application/json"):
        try:
            body = await request.json()
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid JSON body.") from exc
        if not isinstance(body, dict):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Request body must be a JSON object.")
        return body, True
    form = await request.form()
    return {key: value for key, value in form.items() if isinstance(value, str)}, False


@router.get("", response_model=PaginatedIncidentsOut)
def list_incidents(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    total = db.scalar(select(func.count()).select_from(Incident)) or 0
    incidents = db.scalars(
        select(Incident)
        .options(joinedload(Incident.route))
        .order_by(Incident.created_at.desc(), Incident.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    return PaginatedIncidentsOut(
        items=[incident_to_out(incident) for incident in incidents],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post("", status_code=status.HTTP_201_CREATED, response_model=IncidentOut)
async def report_incident(
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    data, is_json = await _read_payload(request)
    try:
        payload = IncidentCreate(**data)
    except ValidationError as exc:
        message = _validation_message(exc)
        if is_json:
            raise HTTPException(status_code=422, detail=message) from exc
        return _error_redirect(message)

    route = db.get(Route, payload.route_id)
    if route is None:
        message = "That route could not be found."
        if is_json:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=message)
        return _error_redirect(message)

    incident = Incident(
        route_id=route.id,
        type=payload.type,
        status=IncidentStatus.OPEN,
        title=payload.title,
        description=payload.description,
        reported_by=user.full_name,
    )
    db.add(incident)
    db.commit()
    db.refresh(incident)

    out = incident_to_out(incident, route.name)
    await broadcast_incident(out, city=route.city, event="incident.created")


    if is_json:
        return JSONResponse(content=out.model_dump(mode="json"), status_code=status.HTTP_201_CREATED)
    return RedirectResponse("/dashboard?reported=1#incidents", status_code=status.HTTP_303_SEE_OTHER)
