"""Pydantic request/response schemas for the licensing API."""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field, model_validator


# ── Enums ──────────────────────────────────────────────────────────────────


class ProductTier(str, Enum):
    """Which product a license unlocks."""

    browser = "browser"
    android = "android"
    desktop = "desktop"
    ios = "ios"


class LicenseStatus(str, Enum):
    """Lifecycle state of a license."""

    active = "active"
    expired = "expired"
    revoked = "revoked"
    regenerated = "regenerated"


class TrialState(str, Enum):
    """Communication-friendly trial status for client apps.

    This enum describes the user-facing trial state so that client apps
    can display appropriate messaging (e.g. "30 days remaining", "Trial
    expired — activate now").

    - ``active``:   License is active and within the 30-day window.
    - ``expiring_soon``: License is active but has <= 7 days remaining.
    - ``expired``:  License has passed its 30-day expiry (locked state).
    - ``locked``:   License is revoked, regenerated, or otherwise unusable.
    - ``unactivated``: License key exists but has never been activated.
    """

    active = "active"
    expiring_soon = "expiring_soon"
    expired = "expired"
    locked = "locked"
    unactivated = "unactivated"


def compute_trial_state(status: LicenseStatus, days_remaining: int) -> TrialState:
    """Derive a user-facing trial state from license status and days remaining.

    This maps the internal license state to a clear communication state that
    client apps can use to show the right messages and CTAs.
    """
    if status in (LicenseStatus.revoked, LicenseStatus.regenerated):
        return TrialState.locked
    if status == LicenseStatus.expired:
        return TrialState.expired
    if status == LicenseStatus.active:
        if days_remaining <= 0:
            return TrialState.expired
        if days_remaining <= 7:
            return TrialState.expiring_soon
        return TrialState.active
    # Fallback for unactivated keys
    return TrialState.unactivated


# ── Request schemas ────────────────────────────────────────────────────────


class GenerateLicenseRequest(BaseModel):
    """Payload to generate a new license key."""

    product_tier: ProductTier
    payment_txn_id: Optional[str] = Field(
        None, description="Payment gateway transaction ID (stub)"
    )


class ValidateLicenseRequest(BaseModel):
    """Payload to validate an existing license."""

    license_key: str = Field(..., min_length=36, max_length=36)
    device_fingerprint: str = Field(..., min_length=1, max_length=512)


class ActivateLicenseRequest(BaseModel):
    """Payload to activate (bind) a license to a device."""

    license_key: str = Field(..., min_length=36, max_length=36)
    device_fingerprint: str = Field(..., min_length=1, max_length=512)
    device_name: Optional[str] = Field(None, max_length=256)


class RegenerateLicenseRequest(BaseModel):
    """Payload to regenerate a license key.

    Accepts either the original license key OR the registered email.
    At least one identifier must be provided for lookup.
    """

    license_key: Optional[str] = Field(
        None, min_length=36, max_length=36,
        description="Original license key to regenerate (alternative to email)"
    )
    email: Optional[str] = Field(
        None, min_length=3, max_length=256,
        description="Registered email for the license (alternative to license_key)"
    )

    @model_validator(mode="after")
    def _require_one_identifier(self) -> "RegenerateLicenseRequest":
        if self.license_key is None and self.email is None:
            raise ValueError(
                "Either 'license_key' or 'email' must be provided"
            )
        return self


class RevokeLicenseRequest(BaseModel):
    """Admin payload to revoke a license key."""

    license_key: str = Field(..., min_length=36, max_length=36)
    reason: Optional[str] = Field(None, max_length=512)


class UnbindLicenseRequest(BaseModel):
    """Admin payload to reset device binding on a license.

    Used for the manual override flow when a user genuinely changes devices.
    A reason is required for audit trail compliance.
    """

    license_key: str = Field(..., min_length=36, max_length=36)
    reason: str = Field(
        ..., min_length=1, max_length=512,
        description="Reason for unbinding (e.g. 'user device change', 'lost device')"
    )


# ── Response schemas ───────────────────────────────────────────────────────


class LicenseResponse(BaseModel):
    """Public representation of a license (no internal IDs exposed)."""

    license_key: str
    product_tier: ProductTier
    status: LicenseStatus
    device_fingerprint_hash: Optional[str] = None
    device_name: Optional[str] = None
    activation_date: Optional[datetime] = None
    expiry_date: Optional[datetime] = None
    days_remaining: int = 0
    regeneration_count: int = 0
    regeneration_limit: int = 3
    created_at: datetime


class ValidateLicenseResponse(BaseModel):
    """Result of a license validation request."""

    valid: bool
    status: LicenseStatus
    product_tier: Optional[ProductTier] = None
    days_remaining: int = 0
    trial_state: TrialState = TrialState.unactivated
    message: str = ""



class GenerateLicenseResponse(BaseModel):
    """Result of a license generation request."""

    license_key: str
    product_tier: ProductTier
    status: LicenseStatus
    message: str = "License key generated successfully"
    activation_instructions: str = (
        "Use this key in the PhishGuard app to activate your 30-day license. "
        "Go to Settings → Activate License → Enter Key. "
        "The 30-day trial starts when you first activate the key on a device."
    )



class ActivateLicenseResponse(BaseModel):
    """Result of a license activation request."""

    success: bool
    license_key: str
    product_tier: ProductTier
    status: LicenseStatus
    days_remaining: int
    trial_state: TrialState = TrialState.unactivated
    message: str



class RegenerateLicenseResponse(BaseModel):
    """Result of a license regeneration request."""

    success: bool
    new_license_key: Optional[str] = None
    message: str


class RevokeLicenseResponse(BaseModel):
    """Result of a license revocation request."""

    success: bool
    message: str


class UnbindLicenseResponse(BaseModel):
    """Result of a device unbinding request."""

    success: bool
    license_key: str
    message: str


class ErrorResponse(BaseModel):
    """Standard error payload."""

    detail: str


class HealthResponse(BaseModel):
    """Health-check response."""

    status: str = "healthy"
    service: str = "phishguard-licensing"
    version: str = "0.1.0"
