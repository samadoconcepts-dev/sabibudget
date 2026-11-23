"""Add a stable Privy identity to users.

Revision ID: 0002_privy_identity
Revises: 0001_initial_schema
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "0002_privy_identity"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade():
    # The original 0001 migration creates tables from current ORM metadata.
    # This guard supports both fresh installs and databases where 0001 was
    # applied before the Privy field was introduced.
    inspector = inspect(op.get_bind())
    columns = {column["name"] for column in inspector.get_columns("users")}
    if "privy_user_id" not in columns:
        op.add_column("users", sa.Column("privy_user_id", sa.String(length=255), nullable=True))

    inspector = inspect(op.get_bind())
    indexes = {index["name"] for index in inspector.get_indexes("users")}
    if "ix_users_privy_user_id" not in indexes:
        op.create_index("ix_users_privy_user_id", "users", ["privy_user_id"], unique=True)


def downgrade():
    inspector = inspect(op.get_bind())
    indexes = {index["name"] for index in inspector.get_indexes("users")}
    if "ix_users_privy_user_id" in indexes:
        op.drop_index("ix_users_privy_user_id", table_name="users")
    columns = {column["name"] for column in inspect(op.get_bind()).get_columns("users")}
    if "privy_user_id" in columns:
        op.drop_column("users", "privy_user_id")
