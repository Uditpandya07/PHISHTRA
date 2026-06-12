from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel

from src.auth import AdminRole, require_role
from src.database import get_session
from src.models import AuditLog

router = APIRouter(prefix="/api/v1/admin/audit", tags=["audit"])

class AuditCreate(BaseModel):
    action: str
    details: str | None = None

@router.post("")
async def create_audit_log(
    data: AuditCreate,
    session: AsyncSession = Depends(get_session),
    admin = Depends(require_role(AdminRole.ADMIN, AdminRole.SUPPORT))
):
    log = AuditLog(admin_user=admin.sub, action=data.action, details=data.details)
    session.add(log)
    await session.commit()
    return {"status": "ok"}

@router.get("")
async def get_audit_logs(
    session: AsyncSession = Depends(get_session),
    admin = Depends(require_role(AdminRole.ADMIN, AdminRole.READ_ONLY))
):
    result = await session.execute(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(50))
    logs = result.scalars().all()
    return [
        {
            "id": l.id, 
            "admin": l.admin_user, 
            "action": l.action, 
            "details": l.details, 
            "time": l.created_at.isoformat()
        } for l in logs
    ]
