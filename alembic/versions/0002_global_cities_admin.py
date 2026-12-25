"""add global cities and admin users

Revision ID: 0002_global_cities_admin
Revises: 0001_initial
Create Date: 2026-12-18 00:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0002_global_cities_admin"
down_revision: Union[str, Sequence[str], None] = "0001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

FK_NAME = "fk_routes_city_id_cities"


def _inspector():
    return sa.inspect(op.get_bind())


def _table_names() -> set[str]:
    return set(_inspector().get_table_names())


def _column_names(table: str) -> set[str]:
    return {column["name"] for column in _inspector().get_columns(table)}


def _index_names(table: str) -> set[str]:
    return {index["name"] for index in _inspector().get_indexes(table)}


def _has_route_city_fk() -> bool:
    return any(
        foreign_key["constrained_columns"] == ["city_id"]
        for foreign_key in _inspector().get_foreign_keys("routes")
    )


def _create_cities() -> None:
    op.create_table(
        "cities",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("country", sa.String(length=120), nullable=False),
        sa.Column("timezone", sa.String(length=80), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_cities_country"), "cities", ["country"], unique=False)
    op.create_index(op.f("ix_cities_id"), "cities", ["id"], unique=False)
    op.create_index(op.f("ix_cities_name"), "cities", ["name"], unique=False)


def _drop_cities_indexes() -> None:
    for name in ("ix_cities_name", "ix_cities_id", "ix_cities_country"):
        if name in _index_names("cities"):
            op.drop_index(name, table_name="cities")


def upgrade() -> None:
    if "is_admin" not in _column_names("users"):
        op.add_column(
            "users",
            sa.Column("is_admin", sa.Boolean(), nullable=False, server_default=sa.false()),
        )

    if "cities" not in _table_names():
        _create_cities()
    else:
        existing = _index_names("cities")
        if "ix_cities_country" not in existing:
            op.create_index(op.f("ix_cities_country"), "cities", ["country"], unique=False)
        if "ix_cities_id" not in existing:
            op.create_index(op.f("ix_cities_id"), "cities", ["id"], unique=False)
        if "ix_cities_name" not in existing:
            op.create_index(op.f("ix_cities_name"), "cities", ["name"], unique=False)

    route_columns = _column_names("routes")
    if "city_id" not in route_columns:
        op.add_column("routes", sa.Column("city_id", sa.Integer(), nullable=True))
    if "ix_routes_city_id" not in _index_names("routes"):
        op.create_index(op.f("ix_routes_city_id"), "routes", ["city_id"], unique=False)

    if not _has_route_city_fk():
        if op.get_bind().dialect.name == "sqlite":
            with op.batch_alter_table("routes") as batch_op:
                batch_op.create_foreign_key(
                    FK_NAME,
                    "cities",
                    ["city_id"],
                    ["id"],
                    ondelete="SET NULL",
                )
        else:
            op.create_foreign_key(
                FK_NAME,
                "routes",
                "cities",
                ["city_id"],
                ["id"],
                ondelete="SET NULL",
            )


def downgrade() -> None:
    if _has_route_city_fk():
        if op.get_bind().dialect.name == "sqlite":
            with op.batch_alter_table("routes") as batch_op:
                batch_op.drop_constraint(FK_NAME, type_="foreignkey")
        else:
            op.drop_constraint(FK_NAME, "routes", type_="foreignkey")

    if "ix_routes_city_id" in _index_names("routes"):
        op.drop_index(op.f("ix_routes_city_id"), table_name="routes")
    if "city_id" in _column_names("routes"):
        op.drop_column("routes", "city_id")

    if "cities" in _table_names():
        _drop_cities_indexes()
        op.drop_table("cities")

    if "is_admin" in _column_names("users"):
        op.drop_column("users", "is_admin")
