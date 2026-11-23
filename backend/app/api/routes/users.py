from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.database import get_db
from app.dependencies.authentication import current_user
from app.models.entities import User

router = APIRouter(prefix="/users", tags=["Users"])

class ProfileUpdate(BaseModel):
    full_name: str = Field(min_length=2, max_length=100)

@router.get("/me")
async def me(user: User = Depends(current_user)):
    return {"id":str(user.id),"email":user.email,"full_name":user.full_name,"is_verified":user.is_verified}

@router.patch("/me")
async def update_me(data: ProfileUpdate, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    user.full_name = data.full_name.strip()
    await db.commit()
    return {"id":str(user.id),"email":user.email,"full_name":user.full_name,"is_verified":user.is_verified}

@router.delete("/me", status_code=204)
async def delete_me(user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    # Soft-delete account access. A retention/anonymisation job must be configured before launch.
    user.is_active = False
    await db.commit()
    return None
