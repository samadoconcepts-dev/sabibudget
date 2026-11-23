"""Create privacy-minimised product activity events.

Revision ID: 0003_activity_events
Revises: 0002_privy_identity
"""
from alembic import op
import sqlalchemy as sa

revision = "0003_activity_events"
down_revision = "0002_privy_identity"
branch_labels = None
depends_on = None


def upgrade():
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
    op.create_index("ix_activity_events_user_id", "activity_events", ["user_id"])
    op.create_index("ix_activity_created_area", "activity_events", ["created_at", "area"])
    op.create_index("ix_activity_user_created", "activity_events", ["user_id", "created_at"])


def downgrade():
    op.drop_index("ix_activity_user_created", table_name="activity_events")
    op.drop_index("ix_activity_created_area", table_name="activity_events")
    op.drop_index("ix_activity_events_user_id", table_name="activity_events")
    op.drop_table("activity_events")
