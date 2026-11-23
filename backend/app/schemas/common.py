from datetime import date, datetime
from decimal import Decimal
from uuid import UUID
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)

class UserOut(ORMModel):
    id: UUID
    email: EmailStr
    full_name: str
    is_verified: bool

class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    full_name: str = Field(min_length=2, max_length=100)

class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

class RefreshIn(BaseModel):
    refresh_token: str = Field(min_length=20, max_length=300)

class TokenOut(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut

class ActionTokenIn(BaseModel):
    token: str = Field(min_length=20, max_length=300)

class TransactionCreate(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=14, decimal_places=2)
    type: str
    category_id: UUID | None = None
    description: str = Field(min_length=1, max_length=160)
    occurred_at: date
    notes: str | None = Field(default=None, max_length=2000)
    @field_validator("type")
    @classmethod
    def valid_type(cls, value: str) -> str:
        if value not in {"income", "expense"}: raise ValueError("type must be income or expense")
        return value

class TransactionUpdate(BaseModel):
    amount: Decimal | None = Field(default=None, gt=0, max_digits=14, decimal_places=2)
    type: str | None = None
    category_id: UUID | None = None
    description: str | None = Field(default=None, min_length=1, max_length=160)
    occurred_at: date | None = None
    notes: str | None = Field(default=None, max_length=2000)

class TransactionOut(ORMModel):
    id: UUID
    type: str
    amount: Decimal
    category_id: UUID | None
    description: str
    occurred_at: date
    notes: str | None
    source: str
    created_at: datetime
    updated_at: datetime

class BudgetIn(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=14, decimal_places=2)
    category_id: UUID | None = None
    period_start: date
    period_end: date
    warning_threshold: int = Field(default=80, ge=1, le=100)

class GoalIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=1000)
    target_amount: Decimal = Field(gt=0, max_digits=14, decimal_places=2)
    target_date: date | None = None

class ContributionIn(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=14, decimal_places=2)
    contributed_at: date
    note: str | None = Field(default=None, max_length=200)

class BillIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    amount: Decimal = Field(gt=0, max_digits=14, decimal_places=2)
    category_id: UUID | None = None
    due_date: date
    frequency: str = "one_time"
    status: str = "upcoming"
    notes: str | None = Field(default=None, max_length=1000)

class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    kind: str
