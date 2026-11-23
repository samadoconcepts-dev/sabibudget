"""Create privacy-minimised product activity events.

Revision ID: 0003_activity_events
Revises: 0002_privy_identity
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "0003_activity_events"
down_revision = "0002_privy_identity"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    if not inspector.has_table("activity_events"):
        op.create_table(
            "activity_events",
            sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
            sa.Column("user_id", sa.Uuid(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("event_name", sa.String(length=80), nullable=False),
            sa.Column("area", sa.String(length=40), nullable=False),
            sa.Column("method", sa.String(length=10), nullable=False),
            sa.Column("route", sa.String(length=160), nullable=False),
            sa.Column("status_code", sa.Integer(), nullable=False),
            sa.Column("duration_ms", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )

    inspector = inspect(bind)
    indexes = {item["name"] for item in inspector.get_indexes("activity_events")}
    for name, columns in (
        ("ix_activity_events_user_id", ["user_id"]),
        ("ix_activity_created_area", ["created_at", "area"]),
        ("ix_activity_user_created", ["user_id", "created_at"]),
    ):
        if name not in indexes:
            op.create_index(name, "activity_events", columns)


def downgrade():
    inspector = inspect(op.get_bind())
    if inspector.has_table("activity_events"):
        indexes = {item["name"] for item in inspector.get_indexes("activity_events")}
        for name in ("ix_activity_user_created", "ix_activity_created_area", "ix_activity_events_user_id"):
            if name in indexes:
                op.drop_index(name, table_name="activity_events")
        op.drop_table("activity_events")
