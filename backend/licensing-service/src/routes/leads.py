from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from pydantic import BaseModel
import logging

from src.database import get_session
from src.models import Lead

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/leads", tags=["Leads"])

class WaitlistRequest(BaseModel):
    email: str

class WaitlistResponse(BaseModel):
    success: bool
    message: str

@router.post("/waitlist", response_model=WaitlistResponse)
async def join_waitlist(req: WaitlistRequest, db: AsyncSession = Depends(get_session)):
    try:
        # Check if email already exists
        result = await db.execute(select(Lead).filter(Lead.email == req.email))
        existing_lead = result.scalars().first()
        if existing_lead:
            return WaitlistResponse(success=True, message="Already joined!")
            
        new_lead = Lead(email=req.email)
        db.add(new_lead)
        await db.commit()
        return WaitlistResponse(success=True, message="Successfully joined waitlist.")
    except Exception as e:
        await db.rollback()
        logger.error(f"Failed to join waitlist: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to join waitlist."
        )
