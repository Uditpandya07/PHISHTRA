"""User registration, authentication, CAPTCHA, OTP, password recovery, and account lifecycle routes."""

from __future__ import annotations

import hashlib
import hmac
import logging
import os
import re
import secrets
import smtplib
import time
import uuid
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

import httpx
import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy import delete, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import settings
from src.database import get_session
from src.models import CaptchaChallenge, CustomRule, License, OtpChallenge, User
from src.rate_limit import count_sign_in, forget_sign_ins, limiter

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/users", tags=["users"])
bearer_scheme = HTTPBearer(auto_error=False)

ALGORITHM = "HS256"
USER_TOKEN_EXPIRE_HOURS = 24 * 7  # 7-day sliding session window
OTP_EXPIRE_MINUTES = 10
CAPTCHA_EXPIRE_MINUTES = 5
MAX_OTP_ATTEMPTS = 5


# ── Helpers ───────────────────────────────────────────────────────────────────


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def hash_password(password: str) -> str:
    """Hash password with salted PBKDF2-HMAC-SHA256 (260,000 iterations)."""
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), 260_000)
    return f"pbkdf2_sha256${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify password against salted PBKDF2 or legacy SHA-256 hash."""
    if stored_hash.startswith("pbkdf2_sha256$"):
        parts = stored_hash.split("$")
        if len(parts) != 3:
            return False
        _, salt, expected_hex = parts
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), 260_000)
        return hmac.compare_digest(dk.hex(), expected_hex)
    legacy = hashlib.sha256(password.encode("utf-8")).hexdigest()
    return hmac.compare_digest(legacy, stored_hash)


def _hash_code(code: str, salt: str) -> str:
    return hashlib.sha256(f"{salt}:{code}".encode("utf-8")).hexdigest()


def _validate_email(email: str) -> str:
    cleaned = email.strip().lower()
    if not re.match(r"^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$", cleaned):
        raise HTTPException(status_code=400, detail="Please enter a valid email address")
    return cleaned


def _validate_password_strength(password: str) -> None:
    if (
        len(password) < 8
        or not re.search(r"[A-Z]", password)
        or not re.search(r"[a-z]", password)
        or not re.search(r"[0-9]", password)
        or not re.search(r"[^A-Za-z0-9]", password)
    ):
        raise HTTPException(
            status_code=400,
            detail="Password must be 8+ chars with uppercase, lowercase, number, and special character",
        )


def _create_user_jwt(user: User) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user.username,
        "user_id": user.id,
        "email": user.email or user.username,
        "role": "user",
        "iat": now,
        "exp": now + timedelta(hours=USER_TOKEN_EXPIRE_HOURS),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    session: AsyncSession = Depends(get_session),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    try:
        payload = jwt.decode(credentials.credentials, settings.secret_key, algorithms=[ALGORITHM])
        username = payload.get("sub")
        if not username:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired. Please sign in again.")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid authentication token")

    result = await session.execute(select(User).where(User.username == username))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User account no longer exists")
    return user


async def require_account_owner(
    username: str, current_user: User = Depends(get_current_user)
) -> User:
    """Guard for /{username}/... routes: only the signed-in owner of that account may use them."""
    if current_user.username != username and current_user.email != username:
        raise HTTPException(status_code=403, detail="Not authorized to access this account")
    return current_user


async def _verify_and_consume_captcha(session: AsyncSession, challenge_id: str, answer: str) -> None:
    if not challenge_id or not answer or not answer.strip():
        raise HTTPException(status_code=400, detail="Please complete the CAPTCHA verification")

    res = await session.execute(
        select(CaptchaChallenge).where(CaptchaChallenge.challenge_id == challenge_id)
    )
    challenge = res.scalar_one_or_none()
    if not challenge or challenge.consumed or _utcnow() > challenge.expires_at:
        raise HTTPException(status_code=400, detail="CAPTCHA expired or invalid. Please refresh and try again.")

    expected_hash = hashlib.sha256(answer.strip().upper().encode("utf-8")).hexdigest()
    challenge.consumed = True
    await session.flush()

    if not hmac.compare_digest(expected_hash, challenge.answer_hash):
        raise HTTPException(status_code=400, detail="Incorrect CAPTCHA code. Please try again.")


async def _check_otp(
    session: AsyncSession, email: str, purpose: str, otp_code: str
) -> OtpChallenge:
    """Return the challenge this code answers, or raise. Every guess uses up one attempt."""
    if not otp_code or len(otp_code.strip()) != 6:
        raise HTTPException(status_code=400, detail="Please enter the 6-digit OTP code")

    res = await session.execute(
        select(OtpChallenge)
        .where(
            OtpChallenge.email == email,
            OtpChallenge.purpose == purpose,
            OtpChallenge.consumed == False,  # noqa: E712
        )
        .order_by(OtpChallenge.created_at.desc())
    )
    otp = res.scalars().first()
    if not otp:
        raise HTTPException(status_code=400, detail="No active OTP found. Please request a new code.")
    if _utcnow() > otp.expires_at:
        raise HTTPException(status_code=400, detail="OTP has expired. Please request a new code.")

    # Count the guess before checking it. It is committed here because get_session() rolls back
    # when this raises, and numbered by the database so that parallel guesses each get their own.
    attempt = await session.scalar(
        update(OtpChallenge)
        .where(OtpChallenge.id == otp.id)
        .values(attempts=OtpChallenge.attempts + 1)
        .returning(OtpChallenge.attempts)
    )
    await session.commit()
    if attempt > MAX_OTP_ATTEMPTS:
        raise HTTPException(status_code=429, detail="Too many incorrect OTP attempts. Request a new code.")

    salt, expected_hex = otp.code_hash.split("$", 1)
    if not hmac.compare_digest(_hash_code(otp_code.strip(), salt), expected_hex):
        remaining = MAX_OTP_ATTEMPTS - attempt
        raise HTTPException(
            status_code=400,
            detail=f"Invalid OTP code ({remaining} attempt{'s' if remaining != 1 else ''} remaining)",
        )
    return otp


async def _verify_and_consume_otp(
    session: AsyncSession, email: str, purpose: str, otp_code: str
) -> None:
    otp = await _check_otp(session, email, purpose, otp_code)
    otp.consumed = True
    await session.flush()


def _send_otp_email_if_configured(recipient: str, code: str, purpose: str) -> bool:
    smtp_host = (os.environ.get("PG_LICENSING_SMTP_HOST") or os.environ.get("SMTP_HOST") or "").strip()
    if not smtp_host:
        return False
    smtp_port = int(os.environ.get("PG_LICENSING_SMTP_PORT") or os.environ.get("SMTP_PORT") or "587")
    smtp_user = os.environ.get("PG_LICENSING_SMTP_USER") or os.environ.get("SMTP_USER") or ""
    smtp_pass = os.environ.get("PG_LICENSING_SMTP_PASSWORD") or os.environ.get("SMTP_PASS") or ""
    sender = os.environ.get("PG_LICENSING_SMTP_FROM") or smtp_user or "phishtra.security@gmail.com"

    msg = EmailMessage()
    purpose_map = {
        "register": "creating your Phishtra account",
        "reset_password": "resetting your Phishtra password",
        "delete_account": "confirming your Phishtra account deletion",
    }
    purpose_phrase = purpose_map.get(purpose, "verifying your Phishtra account")
    msg["Subject"] = f"Your Phishtra verification code: {code}"
    msg["From"] = f"Phishtra <{sender}>"
    msg["To"] = recipient
    msg.set_content(
        f"Hello,\n\n"
        f"We received a request for {purpose_phrase}. Please enter the verification code below to continue:\n\n"
        f"{code}\n\n"
        f"This code expires in {OTP_EXPIRE_MINUTES} minutes. If you did not request this, you can safely ignore this email.\n\n"
        f"Best regards,\nThe Phishtra Team"
    )
    html_body = f"""<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px 16px;background-color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">
  <div style="max-width:480px;margin:0 auto;border:1px solid #e2e8f0;border-radius:10px;padding:28px;">
    <div style="font-size:18px;font-weight:700;letter-spacing:1px;color:#0f172a;margin-bottom:16px;">
      PHISHTRA
    </div>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.6;">Hello,</p>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">
      We received a request for <strong>{purpose_phrase}</strong>. Enter the verification code below to continue:
    </p>
    <div style="margin:0 0 20px;padding:14px 18px;background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;text-align:center;">
      <span style="font-size:28px;font-weight:700;letter-spacing:6px;color:#0f172a;font-family:'Courier New',monospace;">{code}</span>
    </div>
    <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#64748b;">
      This code will expire in <strong>{OTP_EXPIRE_MINUTES} minutes</strong>. Never share this code with anyone.
    </p>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;">
      If you did not make this request, you can safely ignore this email.
    </p>
    <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
    <p style="margin:0;font-size:12px;color:#94a3b8;">
      Best regards,<br />The Phishtra Team
    </p>
  </div>
</body>
</html>"""
    msg.add_alternative(html_body, subtype="html")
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
    return True


def _build_captcha_svg(code: str) -> str:
    """Generate a clean dark-mode SVG CAPTCHA with subtle distortion & noise lines."""
    width, height = 190, 54
    lines = []
    for _ in range(5):
        x1, y1 = secrets.randbelow(width), secrets.randbelow(height)
        x2, y2 = secrets.randbelow(width), secrets.randbelow(height)
        lines.append(
            f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" '
            f'stroke="rgba(0,240,181,0.28)" stroke-width="1.2" />'
        )
    dots = []
    for _ in range(22):
        cx, cy = secrets.randbelow(width), secrets.randbelow(height)
        dots.append(f'<circle cx="{cx}" cy="{cy}" r="1.1" fill="rgba(255,255,255,0.25)" />')

    chars = []
    for idx, ch in enumerate(code):
        x = 20 + idx * 27 + secrets.randbelow(5)
        y = 35 + (secrets.randbelow(9) - 4)
        rot = secrets.randbelow(28) - 14
        color = "#00f0b5" if idx % 2 == 0 else "#ffffff"
        chars.append(
            f'<text x="{x}" y="{y}" fill="{color}" font-family="monospace" '
            f'font-size="24" font-weight="700" transform="rotate({rot} {x} {y})">{ch}</text>'
        )

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}" style="background:#0d111a;border-radius:10px;">'
        f'{"".join(lines)}{"".join(dots)}{"".join(chars)}</svg>'
    )


# ── Schemas ───────────────────────────────────────────────────────────────────


class SendOtpRequest(BaseModel):
    email: str
    purpose: str = Field(..., pattern="^(register|reset_password|delete_account)$")
    captcha_id: str
    captcha_answer: str


class VerifyOtpRequest(BaseModel):
    email: str
    purpose: str = Field(..., pattern="^(register|reset_password|delete_account)$")
    otp_code: str


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=128)
    email: str
    phone: str | None = Field(default=None, max_length=32)
    organization: str | None = Field(default=None, max_length=128)
    country: str | None = Field(default=None, max_length=64)
    password: str
    confirm_password: str
    security_question: str | None = Field(default=None, max_length=256)
    security_answer: str | None = Field(default=None, max_length=256)
    accepted_terms: bool = True
    otp_code: str
    captcha_id: str
    captcha_answer: str


class UserLoginRequest(BaseModel):
    username: str = Field(..., max_length=256)  # email or username
    password: str
    captcha_id: str | None = None
    captcha_answer: str | None = None


class GoogleAuthRequest(BaseModel):
    credential: str = Field(..., min_length=20)


class ForgotPasswordResetRequest(BaseModel):
    email: str
    otp_code: str
    new_password: str
    confirm_password: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str
    confirm_password: str


class DeleteAccountRequest(BaseModel):
    password: str
    otp_code: str
    confirmation_text: str


class ProfileUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, max_length=128)
    phone: str | None = Field(default=None, max_length=32)
    organization: str | None = Field(default=None, max_length=128)
    country: str | None = Field(default=None, max_length=64)


class RuleCreate(BaseModel):
    domain: str
    action: str


# ── Endpoints ─────────────────────────────────────────────────────────────────


@router.get("/captcha")
async def generate_captcha(session: AsyncSession = Depends(get_session)):
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    code = "".join(secrets.choice(alphabet) for _ in range(6))
    challenge_id = str(uuid.uuid4())
    answer_hash = hashlib.sha256(code.encode("utf-8")).hexdigest()

    challenge = CaptchaChallenge(
        challenge_id=challenge_id,
        answer_hash=answer_hash,
        expires_at=_utcnow() + timedelta(minutes=CAPTCHA_EXPIRE_MINUTES),
    )
    session.add(challenge)
    await session.commit()

    return {
        "challenge_id": challenge_id,
        "svg": _build_captcha_svg(code),
        "expires_in_seconds": CAPTCHA_EXPIRE_MINUTES * 60,
    }


@router.post("/otp/send")
async def send_otp(data: SendOtpRequest, session: AsyncSession = Depends(get_session)):
    email = _validate_email(data.email)
    await _verify_and_consume_captcha(session, data.captcha_id, data.captcha_answer)

    existing_res = await session.execute(
        select(User).where(or_(User.email == email, User.username == email))
    )
    existing_user = existing_res.scalar_one_or_none()

    if data.purpose == "register" and existing_user:
        raise HTTPException(status_code=400, detail="An account with this email already exists")
    if data.purpose in ("reset_password", "delete_account") and not existing_user:
        raise HTTPException(status_code=404, detail="No account found with this email address")

    # Invalidate prior unconsumed OTPs for same email & purpose
    prev_res = await session.execute(
        select(OtpChallenge).where(
            OtpChallenge.email == email,
            OtpChallenge.purpose == data.purpose,
            OtpChallenge.consumed == False,  # noqa: E712
        )
    )
    for row in prev_res.scalars().all():
        row.consumed = True

    code = f"{secrets.randbelow(900000) + 100000}"
    salt = secrets.token_hex(8)
    otp = OtpChallenge(
        email=email,
        purpose=data.purpose,
        code_hash=f"{salt}${_hash_code(code, salt)}",
        expires_at=_utcnow() + timedelta(minutes=OTP_EXPIRE_MINUTES),
    )
    session.add(otp)
    await session.commit()

    emailed = False
    try:
        emailed = _send_otp_email_if_configured(email, code, data.purpose)
    except Exception as exc:
        logger.warning("SMTP delivery failed: %s", exc)

    if not emailed and not settings.is_development:
        logger.error("A verification code could not be emailed; check the PG_LICENSING_SMTP_* environment variables")
        otp.consumed = True  # nobody received this code, so it must not stay valid
        await session.commit()
        raise HTTPException(
            status_code=503,
            detail="We could not email your verification code. Please try again later or contact support.",
        )

    resp: dict[str, object] = {
        "status": "ok",
        "message": f"6-digit verification code sent to {email}" if emailed else f"Verification code generated for {email}",
        "expires_in_seconds": OTP_EXPIRE_MINUTES * 60,
    }
    if not emailed:
        resp["dev_otp_preview"] = code
    return resp


@router.post("/otp/verify")
async def verify_otp_preview(data: VerifyOtpRequest, session: AsyncSession = Depends(get_session)):
    await _check_otp(session, _validate_email(data.email), data.purpose, data.otp_code)
    return {"status": "ok", "valid": True}


@router.post("/register")
async def register_user(data: RegisterRequest, session: AsyncSession = Depends(get_session)):
    email = _validate_email(data.email)
    if not data.accepted_terms:
        raise HTTPException(status_code=400, detail="You must accept the Terms of Service and Privacy Policy")
    if data.password != data.confirm_password:
        raise HTTPException(status_code=400, detail="Passwords do not match")
    _validate_password_strength(data.password)

    await _verify_and_consume_captcha(session, data.captcha_id, data.captcha_answer)
    await _verify_and_consume_otp(session, email, "register", data.otp_code)

    existing = await session.execute(
        select(User).where(or_(User.username == email, User.email == email))
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="An account with this email already exists")

    sec_ans_hash = None
    if data.security_answer and data.security_answer.strip():
        salt = secrets.token_hex(8)
        sec_ans_hash = f"{salt}${_hash_code(data.security_answer.strip().lower(), salt)}"

    user = User(
        username=email,
        email=email,
        full_name=data.full_name.strip(),
        phone=data.phone.strip() if data.phone else None,
        organization=data.organization.strip() if data.organization else None,
        country=data.country.strip() if data.country else None,
        security_question=data.security_question.strip() if data.security_question else None,
        security_answer_hash=sec_ans_hash,
        is_verified=True,
        accepted_terms=True,
        password_hash=hash_password(data.password),
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)

    token = _create_user_jwt(user)
    return {
        "status": "ok",
        "message": "Account created and verified successfully",
        "access_token": token,
        "token_type": "bearer",
        "username": user.username,
        "email": user.email,
        "full_name": user.full_name,
    }


@router.post("/login")
@limiter.limit(settings.rate_limit_login)
async def login_user(
    request: Request,
    response: Response,
    data: UserLoginRequest,
    session: AsyncSession = Depends(get_session),
):
    identifier = data.username.strip().lower()
    if data.captcha_id is not None or data.captcha_answer is not None:
        await _verify_and_consume_captcha(session, data.captcha_id or "", data.captcha_answer or "")

    # Counted before the password is checked, so that parallel guesses cannot slip through.
    if not count_sign_in(identifier):
        raise HTTPException(
            status_code=429,
            detail="Too many sign-in attempts for this account. Reset your password, or try again in an hour.",
        )

    res = await session.execute(
        select(User).where(or_(User.username == identifier, User.email == identifier))
    )
    user = res.scalar_one_or_none()

    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    forget_sign_ins(identifier)

    # Transparently upgrade legacy SHA-256 hash to PBKDF2 on successful login
    if not user.password_hash.startswith("pbkdf2_sha256$"):
        user.password_hash = hash_password(data.password)
        await session.commit()

    token = _create_user_jwt(user)
    return {
        "access_token": token,
        "token_type": "bearer",
        "username": user.username,
        "email": user.email or user.username,
        "full_name": user.full_name,
    }


async def _verify_google_id_token(id_token: str, expected_client_id: str) -> dict:
    """Verify a Google GIS ID token via Google's tokeninfo endpoint."""
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": id_token},
            )
    except httpx.HTTPError as exc:
        logger.warning("Google tokeninfo request failed: %s", exc)
        raise HTTPException(
            status_code=502,
            detail="Unable to reach Google authentication service. Please try again.",
        ) from exc

    if resp.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid or expired Google credential")

    payload = resp.json()
    aud = str(payload.get("aud") or "")
    iss = str(payload.get("iss") or "")
    email_verified = payload.get("email_verified")
    exp_raw = payload.get("exp")

    if aud != expected_client_id:
        raise HTTPException(status_code=401, detail="Google token audience mismatch")
    if iss not in ("accounts.google.com", "https://accounts.google.com"):
        raise HTTPException(status_code=401, detail="Invalid Google token issuer")
    if email_verified not in (True, "true", "True"):
        raise HTTPException(status_code=401, detail="Google account email is not verified")
    try:
        if int(exp_raw) <= int(time.time()):
            raise HTTPException(status_code=401, detail="Google credential has expired")
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=401, detail="Invalid Google credential expiry") from exc

    if not payload.get("email"):
        raise HTTPException(status_code=401, detail="Google account did not provide an email")
    return payload


@router.get("/oauth/google/config")
async def get_google_oauth_config():
    client_id = (
        settings.google_client_id
        or os.environ.get("PG_LICENSING_GOOGLE_CLIENT_ID")
        or os.environ.get("GOOGLE_CLIENT_ID")
        or ""
    ).strip()
    return {"enabled": bool(client_id), "client_id": client_id}


@router.post("/google")
async def google_oauth_login(
    data: GoogleAuthRequest, session: AsyncSession = Depends(get_session)
):
    client_id = (
        settings.google_client_id
        or os.environ.get("PG_LICENSING_GOOGLE_CLIENT_ID")
        or os.environ.get("GOOGLE_CLIENT_ID")
        or ""
    ).strip()
    if not client_id:
        raise HTTPException(
            status_code=503,
            detail="Google Sign-In is not configured on the licensing server.",
        )

    claims = await _verify_google_id_token(data.credential.strip(), client_id)
    email = _validate_email(str(claims["email"]))
    google_name = str(claims.get("name") or "").strip()[:128] or None

    res = await session.execute(
        select(User).where(or_(User.email == email, User.username == email))
    )
    user = res.scalar_one_or_none()
    is_new_user = False

    if user is None:
        is_new_user = True
        user = User(
            username=email,
            email=email,
            full_name=google_name or email.split("@")[0],
            is_verified=True,
            accepted_terms=True,
            password_hash=hash_password(secrets.token_urlsafe(32)),
        )
        session.add(user)
        await session.commit()
        await session.refresh(user)
    else:
        changed = False
        if not user.is_verified:
            user.is_verified = True
            changed = True
        if not user.full_name and google_name:
            user.full_name = google_name
            changed = True
        if changed:
            user.updated_at = _utcnow()
            await session.commit()

    token = _create_user_jwt(user)
    return {
        "status": "ok",
        "access_token": token,
        "token_type": "bearer",
        "username": user.username,
        "email": user.email or user.username,
        "full_name": user.full_name,
        "is_new_user": is_new_user,
    }


@router.post("/forgot-password/reset")
async def forgot_password_reset(
    data: ForgotPasswordResetRequest, session: AsyncSession = Depends(get_session)
):
    email = _validate_email(data.email)
    if data.new_password != data.confirm_password:
        raise HTTPException(status_code=400, detail="New passwords do not match")
    _validate_password_strength(data.new_password)

    await _verify_and_consume_otp(session, email, "reset_password", data.otp_code)

    res = await session.execute(
        select(User).where(or_(User.email == email, User.username == email))
    )
    user = res.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="Account not found")

    user.password_hash = hash_password(data.new_password)
    user.updated_at = _utcnow()
    await session.commit()
    forget_sign_ins(email)
    return {"status": "ok", "message": "Password reset successfully. You can now sign in."}


@router.post("/change-password")
async def change_password(
    data: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    if not verify_password(data.current_password, current_user.password_hash):
        raise HTTPException(status_code=401, detail="Current password is incorrect")
    if data.new_password != data.confirm_password:
        raise HTTPException(status_code=400, detail="New passwords do not match")
    if data.current_password == data.new_password:
        raise HTTPException(status_code=400, detail="New password must be different from current password")
    _validate_password_strength(data.new_password)

    current_user.password_hash = hash_password(data.new_password)
    current_user.updated_at = _utcnow()
    await session.commit()
    return {"status": "ok", "message": "Password updated successfully"}


@router.delete("/account")
async def delete_account(
    data: DeleteAccountRequest,
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    if data.confirmation_text.strip().upper() != "DELETE":
        raise HTTPException(status_code=400, detail="Please type DELETE to confirm account deletion")
    if not verify_password(data.password, current_user.password_hash):
        raise HTTPException(status_code=401, detail="Incorrect password")

    email = current_user.email or current_user.username
    await _verify_and_consume_otp(session, email, "delete_account", data.otp_code)

    await session.execute(delete(CustomRule).where(CustomRule.username == current_user.username))
    await session.execute(delete(OtpChallenge).where(OtpChallenge.email == email))
    await session.delete(current_user)
    await session.commit()
    return {"status": "ok", "message": "Account permanently deleted"}


@router.get("/{username}/rules")
async def get_user_rules(
    username: str,
    _owner: User = Depends(require_account_owner),
    session: AsyncSession = Depends(get_session),
):
    result = await session.execute(select(CustomRule).where(CustomRule.username == username))
    rules = result.scalars().all()
    return [{"id": r.id, "domain": r.domain, "action": r.action} for r in rules]


@router.post("/{username}/rules")
async def add_user_rule(
    username: str,
    data: RuleCreate,
    _owner: User = Depends(require_account_owner),
    session: AsyncSession = Depends(get_session),
):
    rule = CustomRule(username=username, domain=data.domain, action=data.action)
    session.add(rule)
    await session.commit()
    return {"status": "ok"}


@router.delete("/{username}/rules/{rule_id}")
async def delete_user_rule(
    username: str,
    rule_id: int,
    _owner: User = Depends(require_account_owner),
    session: AsyncSession = Depends(get_session),
):
    rule = await session.execute(
        select(CustomRule).where(CustomRule.id == rule_id, CustomRule.username == username)
    )
    rule = rule.scalar_one_or_none()
    if rule:
        await session.delete(rule)
        await session.commit()
    return {"status": "ok"}


@router.get("/{username}/profile")
async def get_user_profile(user: User = Depends(require_account_owner)):
    return {
        "username": user.username,
        "email": user.email or user.username,
        "full_name": user.full_name or "",
        "phone": user.phone or "",
        "organization": user.organization or "",
        "country": user.country or "",
        "is_verified": bool(user.is_verified),
        "created_at": user.created_at.isoformat(),
    }


@router.put("/{username}/profile")
async def update_user_profile(
    data: ProfileUpdateRequest,
    current_user: User = Depends(require_account_owner),
    session: AsyncSession = Depends(get_session),
):
    if data.full_name is not None:
        current_user.full_name = data.full_name.strip()
    if data.phone is not None:
        current_user.phone = data.phone.strip() or None
    if data.organization is not None:
        current_user.organization = data.organization.strip() or None
    if data.country is not None:
        current_user.country = data.country.strip() or None
    current_user.updated_at = _utcnow()
    await session.commit()

    return {
        "status": "ok",
        "username": current_user.username,
        "email": current_user.email or current_user.username,
        "full_name": current_user.full_name or "",
        "phone": current_user.phone or "",
        "organization": current_user.organization or "",
        "country": current_user.country or "",
        "is_verified": bool(current_user.is_verified),
        "created_at": current_user.created_at.isoformat(),
    }


@router.post("/session/refresh")
async def refresh_user_session(current_user: User = Depends(get_current_user)):
    """Slide the authenticated user's session forward when they are active."""
    token = _create_user_jwt(current_user)
    return {
        "access_token": token,
        "token_type": "bearer",
        "email": current_user.username,
        "full_name": current_user.full_name,
    }


@router.get("/{username}/licenses")
async def get_user_licenses(
    username: str,
    _owner: User = Depends(require_account_owner),
    session: AsyncSession = Depends(get_session),
):
    from src.models import LicenseDevice
    from sqlalchemy import func

    result = await session.execute(select(License).where(License.username == username))
    licenses = result.scalars().all()

    out = []
    for lic in licenses:
        cnt_res = await session.execute(
            select(func.count(LicenseDevice.id)).where(LicenseDevice.license_id == lic.id)
        )
        dev_count = int(cnt_res.scalar() or 0)
        if dev_count == 0 and lic.device_fingerprint_hash:
            dev_count = 1
        out.append(
            {
                "license_key": lic.license_key,
                "product_tier": lic.product_tier,
                "plan_tier": getattr(lic, "plan_tier", "developer_trial"),
                "max_devices": getattr(lic, "max_devices", 1),
                "active_devices": dev_count,
                "status": lic.status,
                "device_name": lic.device_name,
                "days_remaining": lic.days_remaining(),
                "created_at": lic.created_at.isoformat(),
            }
        )
    return out
