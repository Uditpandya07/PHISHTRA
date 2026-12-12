"""Support & complaint ticket routes with admin email reply support."""

from __future__ import annotations

from datetime import datetime, timezone
import logging
import os
import smtplib
from email.message import EmailMessage
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.auth import AdminRole, require_role
from src.database import get_session
from src.models import SupportTicket
from src.rate_limit import limiter

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/support", tags=["support"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class CreateTicketRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=128)
    email: str = Field(..., min_length=5, max_length=255)
    category: str = Field("general", max_length=64)
    subject: str = Field(..., min_length=3, max_length=200)
    license_key: str | None = Field(None, max_length=64)
    message: str = Field(..., min_length=5, max_length=4000)


class ReplyTicketRequest(BaseModel):
    reply_message: str = Field(..., min_length=2, max_length=4000)


def _get_smtp_config() -> dict:
    smtp_host = (os.getenv("PG_LICENSING_SMTP_HOST") or os.getenv("SMTP_HOST") or "").strip()
    smtp_port = int((os.getenv("PG_LICENSING_SMTP_PORT") or os.getenv("SMTP_PORT") or "587").strip())
    smtp_user = (os.getenv("PG_LICENSING_SMTP_USER") or os.getenv("SMTP_USER") or "").strip()
    smtp_pass = (os.getenv("PG_LICENSING_SMTP_PASSWORD") or os.getenv("SMTP_PASS") or "").strip()
    smtp_from = (os.getenv("PG_LICENSING_SMTP_FROM") or os.getenv("SMTP_FROM") or smtp_user or "support@phishtra.com").strip()
    return {
        "configured": bool(smtp_host),
        "host": smtp_host,
        "port": smtp_port,
        "user": smtp_user,
        "from_email": smtp_from,
        "has_credentials": bool(smtp_user and smtp_pass),
    }


def _send_reply_email_if_configured(recipient: str, subject: str, reply_body: str) -> tuple[bool, str]:
    cfg = _get_smtp_config()
    smtp_host = cfg["host"]
    if not smtp_host:
        return False, "SMTP_HOST is not configured in the backend environment."
    smtp_port = cfg["port"]
    smtp_user = cfg["user"]
    smtp_pass = (os.getenv("PG_LICENSING_SMTP_PASSWORD") or os.getenv("SMTP_PASS") or "").strip()
    smtp_from = cfg["from_email"]

    msg = EmailMessage()
    msg["Subject"] = f"Re: {subject} [Phishtra Support]"
    msg["From"] = smtp_from
    msg["To"] = recipient
    msg["Reply-To"] = smtp_from
    msg.set_content(reply_body)

    try:
        if smtp_port == 465:
            with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=10) as server:
                if smtp_user and smtp_pass:
                    server.login(smtp_user, smtp_pass)
                server.send_message(msg)
        else:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=10) as server:
                server.ehlo()
                if server.has_extn("starttls"):
                    server.starttls()
                    server.ehlo()
                if smtp_user and smtp_pass:
                    server.login(smtp_user, smtp_pass)
                server.send_message(msg)
        return True, f"Email dispatched via {smtp_host}:{smtp_port}"
    except Exception as exc:
        logger.warning("Failed to send support reply email via SMTP: %s", exc, exc_info=True)
        return False, f"SMTP error: {exc}"


def _serialize_ticket(t: SupportTicket) -> dict:
    return {
        "id": t.id,
        "name": t.name,
        "email": t.email,
        "category": t.category,
        "subject": t.subject,
        "license_key": t.license_key,
        "message": t.message,
        "ip_address": t.ip_address,
        "status": t.status,
        "admin_reply": t.admin_reply,
        "replied_by": t.replied_by,
        "replied_at": t.replied_at.isoformat() + "Z" if t.replied_at else None,
        "created_at": t.created_at.isoformat() + "Z" if t.created_at else None,
    }


@router.post("/tickets", status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
async def submit_support_ticket(
    request: Request,
    response: Response,
    req: CreateTicketRequest,
    session: AsyncSession = Depends(get_session),
):
    """Submit a user complaint, license appeal, or support request."""
    if "@" not in req.email or "." not in req.email:
        raise HTTPException(status_code=400, detail="Please provide a valid email address.")

    forwarded = request.headers.get("x-forwarded-for", "")
    client_ip = forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else None)

    ticket = SupportTicket(
        name=req.name.strip(),
        email=req.email.strip().lower(),
        category=req.category.strip() or "general",
        subject=req.subject.strip(),
        license_key=req.license_key.strip() if req.license_key else None,
        message=req.message.strip(),
        ip_address=client_ip,
        status="open",
    )
    session.add(ticket)
    await session.commit()
    await session.refresh(ticket)

    return {
        "success": True,
        "ticket_id": ticket.id,
        "status": ticket.status,
        "message": "Your message has been logged for our support team.",
    }


@router.get("/smtp-status")
async def get_smtp_status(
    _admin=Depends(require_role(AdminRole.ADMIN, AdminRole.SUPPORT)),
):
    """Return current SMTP configuration status (without exposing password)."""
    return _get_smtp_config()


@router.post("/smtp-test")
async def test_smtp_delivery(
    payload: dict,
    _admin=Depends(require_role(AdminRole.ADMIN)),
):
    """Send a test email to verify SMTP credentials and connectivity."""
    recipient = (payload.get("to") or "").strip()
    if not recipient or "@" not in recipient:
        raise HTTPException(status_code=400, detail="Provide a valid recipient email address.")
    sent, detail = _send_reply_email_if_configured(
        recipient,
        "SMTP Configuration Verification",
        "This is an automated verification email from the Phishtra Admin Support Portal.",
    )
    return {"success": sent, "detail": detail}


@router.get("/tickets")
async def list_support_tickets(
    session: AsyncSession = Depends(get_session),
    _admin=Depends(require_role(AdminRole.ADMIN, AdminRole.SUPPORT, AdminRole.READ_ONLY)),
):
    """List all user support tickets and complaints (admin), open tickets first."""
    res = await session.execute(select(SupportTicket).order_by(desc(SupportTicket.created_at)))
    tickets = list(res.scalars().all())
    tickets.sort(key=lambda t: (0 if t.status == "open" else 1))
    return [_serialize_ticket(t) for t in tickets]


@router.post("/tickets/{ticket_id}/reply")
async def reply_to_ticket(
    ticket_id: int,
    req: ReplyTicketRequest,
    session: AsyncSession = Depends(get_session),
    admin=Depends(require_role(AdminRole.ADMIN, AdminRole.SUPPORT)),
):
    """Record an admin reply and send email if SMTP is configured."""
    res = await session.execute(select(SupportTicket).where(SupportTicket.id == ticket_id))
    ticket = res.scalar_one_or_none()
    if ticket is None:
        raise HTTPException(status_code=404, detail="Support ticket not found.")

    ticket.admin_reply = req.reply_message.strip()
    ticket.replied_by = getattr(admin, "username", "admin")
    ticket.replied_at = _utcnow()
    ticket.status = "replied"
    await session.commit()
    await session.refresh(ticket)

    email_sent, smtp_detail = _send_reply_email_if_configured(ticket.email, ticket.subject, ticket.admin_reply)
    mailto_url = (
        f"mailto:{quote(ticket.email)}"
        f"?subject={quote(f'Re: {ticket.subject} [Phishtra Support]')}"
        f"&body={quote(ticket.admin_reply)}"
    )

    return {
        "success": True,
        "email_sent": email_sent,
        "smtp_detail": smtp_detail,
        "mailto_url": mailto_url,
        "ticket": _serialize_ticket(ticket),
    }
