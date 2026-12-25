"""add subscriptions and payments"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0003_subscriptions"
down_revision: Union[str, Sequence[str], None] = "0002_global_cities_admin"
branch_labels = None
depends_on = None

def upgrade() -> None:
    op.create_table(
        "subscriptions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("plan", sa.String(16), nullable=False, server_default="monthly"),
        sa.Column("status", sa.String(16), nullable=False, server_default="trialing"),
        sa.Column("currency", sa.String(3), nullable=False, server_default="KES"),
        sa.Column("amount_minor", sa.Integer(), nullable=False, server_default="10000"),
        sa.Column("country", sa.String(2)),
        sa.Column("phone", sa.String(20)),
        sa.Column("provider", sa.String(16), nullable=False, server_default="none"),
        sa.Column("provider_customer_id", sa.String(255)),
        sa.Column("provider_subscription_id", sa.String(255)),
        sa.Column("auto_renew", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("trial_ends_at", sa.DateTime(timezone=True)),
        sa.Column("current_period_end", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_subscriptions_user_id", "subscriptions", ["user_id"])
    op.create_index("ix_subscriptions_status", "subscriptions", ["status"])
    op.create_table(
        "payments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("provider", sa.String(16), nullable=False),
        sa.Column("provider_tx_id", sa.String(255), nullable=False, unique=True),
        sa.Column("amount_minor", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="pending"),
        sa.Column("raw_payload", sa.String(4000)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_payments_user_id", "payments", ["user_id"])
    op.create_index("ix_payments_provider_tx_id", "payments", ["provider_tx_id"])

def downgrade() -> None:
    op.drop_table("payments")
    op.drop_table("subscriptions")
