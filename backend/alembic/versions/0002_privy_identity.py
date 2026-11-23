"""Add a stable Privy identity to users.

Revision ID: 0002_privy_identity
Revises: 0001_initial_schema
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_privy_identity"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("privy_user_id", sa.String(length=255), nullable=True))
    op.create_index("ix_users_privy_user_id", "users", ["privy_user_id"], unique=True)


def downgrade():
    op.drop_index("ix_users_privy_user_id", table_name="users")
    op.drop_column("users", "privy_user_id")
