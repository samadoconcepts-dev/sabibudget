from pydantic import BaseModel, Field


class PrivyLoginIn(BaseModel):
    access_token: str = Field(min_length=20, max_length=10_000)
    identity_token: str = Field(min_length=20, max_length=10_000)
