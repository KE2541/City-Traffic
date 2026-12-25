from datetime import datetime, timezone

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_serializer, field_validator

from app.models import IncidentStatus, IncidentType, TrafficStatus


class UserCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)

    @field_validator("full_name")
    @classmethod
    def normalize_full_name(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 2:
            raise ValueError("Please enter your full name (at least 2 characters).")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()

    @field_validator("password")
    @classmethod
    def check_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 characters.")
        return value


class UserLogin(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=72)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=72)
    new_password: str = Field(min_length=8, max_length=72)
    confirm_password: str = Field(min_length=8, max_length=72)

    @field_validator("new_password", "confirm_password")
    @classmethod
    def check_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 characters.")
        return value


class ForgotPasswordRequest(BaseModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=20, max_length=512)
    new_password: str = Field(min_length=8, max_length=72)
    confirm_password: str = Field(min_length=8, max_length=72)

    @field_validator("new_password", "confirm_password")
    @classmethod
    def check_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 characters.")
        return value


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    is_active: bool
    is_admin: bool = False
    created_at: datetime


class CityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    country: str
    timezone: str
    latitude: float
    longitude: float


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class RouteLiveOut(BaseModel):
    id: int
    name: str
    city: str
    start_point: str
    end_point: str
    distance_km: float
    status: TrafficStatus | None = None
    travel_time_minutes: int | None = None
    delay_minutes: int | None = None
    description: str | None = None
    updated_at: datetime | None = None

    @field_serializer("updated_at")
    def serialize_updated_at(self, value: datetime | None) -> str | None:
        if value is None:
            return None
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()


class IncidentCreate(BaseModel):
    route_id: int = Field(gt=0)
    type: IncidentType
    title: str = Field(min_length=4, max_length=160)
    description: str = Field(default="", max_length=500)

    @field_validator("type", mode="before")
    @classmethod
    def normalize_type(cls, value):
        if isinstance(value, str):
            return value.strip().upper()
        return value

    @field_validator("title")
    @classmethod
    def normalize_title(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 4:
            raise ValueError("Please describe the incident in at least 4 characters.")
        return cleaned

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str) -> str:
        return " ".join(value.split())


class IncidentOut(BaseModel):
    id: int
    route_id: int
    route_name: str
    type: IncidentType
    status: IncidentStatus
    title: str
    description: str
    reported_by: str
    created_at: datetime

    @field_serializer("created_at")
    def serialize_created_at(self, value: datetime) -> str:
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()


class RouteCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    city: str = Field(min_length=2, max_length=80)
    city_id: int | None = None
    start_point: str = Field(min_length=2, max_length=160)
    end_point: str = Field(min_length=2, max_length=160)
    distance_km: float = Field(gt=0)

    @field_validator("name", "city", "start_point", "end_point")
    @classmethod
    def normalize_text(cls, value: str) -> str:
        return " ".join(value.split())


class RouteUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    city: str | None = Field(default=None, min_length=2, max_length=80)
    city_id: int | None = None
    start_point: str | None = Field(default=None, min_length=2, max_length=160)
    end_point: str | None = Field(default=None, min_length=2, max_length=160)
    distance_km: float | None = Field(default=None, gt=0)


class TrafficUpdateCreate(BaseModel):
    route_id: int = Field(gt=0)
    status: TrafficStatus
    travel_time_minutes: int = Field(gt=0)
    delay_minutes: int = Field(ge=0)
    description: str = Field(default="", max_length=500)

    @field_validator("status", mode="before")
    @classmethod
    def normalize_status(cls, value):
        if isinstance(value, str):
            return value.strip().upper()
        return value

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str) -> str:
        return " ".join(value.split())


class IncidentStatusUpdate(BaseModel):
    status: IncidentStatus


class PaginatedRoutesOut(BaseModel):
    items: list[RouteLiveOut]
    total: int
    limit: int
    offset: int


class PaginatedIncidentsOut(BaseModel):
    items: list[IncidentOut]
    total: int
    limit: int
    offset: int
