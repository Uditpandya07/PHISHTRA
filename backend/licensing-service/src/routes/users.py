from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel
import hashlib

from src.database import get_session
from src.models import User, CustomRule

router = APIRouter(prefix="/api/v1/users", tags=["users"])

class UserAuth(BaseModel):
    username: str
    password: str

def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode()).hexdigest()

@router.post("/register")
async def register_user(data: UserAuth, session: AsyncSession = Depends(get_session)):
    existing = await session.execute(select(User).where(User.username == data.username))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Username already exists")
    
    user = User(username=data.username, password_hash=hash_password(data.password))
    session.add(user)
    await session.commit()
    return {"status": "ok", "message": "User created successfully"}

@router.post("/login")
async def login_user(data: UserAuth, session: AsyncSession = Depends(get_session)):
    user = await session.execute(select(User).where(User.username == data.username))
    user = user.scalar_one_or_none()
    
    if not user or user.password_hash != hash_password(data.password):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    
    token = f"user-token-{user.id}-{hash_password(data.username)[:10]}"
    return {"access_token": token, "token_type": "bearer", "username": user.username}

class RuleCreate(BaseModel):
    domain: str
    action: str

@router.get("/{username}/rules")
async def get_user_rules(username: str, session: AsyncSession = Depends(get_session)):
    result = await session.execute(select(CustomRule).where(CustomRule.username == username))
    rules = result.scalars().all()
    return [{"id": r.id, "domain": r.domain, "action": r.action} for r in rules]

@router.post("/{username}/rules")
async def add_user_rule(username: str, data: RuleCreate, session: AsyncSession = Depends(get_session)):
    rule = CustomRule(username=username, domain=data.domain, action=data.action)
    session.add(rule)
    await session.commit()
    return {"status": "ok"}

@router.delete("/{username}/rules/{rule_id}")
async def delete_user_rule(username: str, rule_id: int, session: AsyncSession = Depends(get_session)):
    rule = await session.execute(select(CustomRule).where(CustomRule.id == rule_id, CustomRule.username == username))
    rule = rule.scalar_one_or_none()
    if rule:
        await session.delete(rule)
        await session.commit()
    return {"status": "ok"}

@router.get("/{username}/profile")
async def get_user_profile(username: str, session: AsyncSession = Depends(get_session)):
    user = await session.execute(select(User).where(User.username == username))
    user = user.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    return {
        "username": user.username,
        "email": user.username, # Default email to username for now
        "created_at": user.created_at.isoformat()
    }

@router.get("/{username}/licenses")
async def get_user_licenses(username: str, session: AsyncSession = Depends(get_session)):
    from src.models import License
    result = await session.execute(select(License).where(License.username == username))
    licenses = result.scalars().all()
    
    return [{
        "license_key": l.license_key,
        "product_tier": l.product_tier,
        "status": l.status,
        "device_name": l.device_name,
        "days_remaining": l.days_remaining(),
        "created_at": l.created_at.isoformat()
    } for l in licenses]
