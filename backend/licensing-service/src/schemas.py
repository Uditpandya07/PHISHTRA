"""Pydantic request/response schemas for the licensing API."""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field, computed_field, model_validator


# ── Enums ──────────────────────────────────────────────────────────────────


class ProductTier(str, Enum):
    """Which product a license unlocks."""

    browser = "browser"
    android = "android"
    desktop = "desktop"
    ios = "ios"


class PlanTier(str, Enum):
    """Commercial subscription / trial tier governing device quotas and features."""

    developer_trial = "developer_trial"
    pro_shield = "pro_shield"
    enterprise_fleet = "enterprise_fleet"


PLAN_MAX_DEVICES: dict[PlanTier, int] = {
    PlanTier.developer_trial: 1,
    PlanTier.pro_shield: 5,
    PlanTier.enterprise_fleet: 50,
}


class LicenseStatus(str, Enum):
    """Lifecycle state of a license."""

    active = "active"
    paused = "paused"
    expired = "expired"
    revoked = "revoked"
    regenerated = "regenerated"


class TrialState(str, Enum):
    """Communication-friendly trial status for client apps.

    This enum describes the user-facing trial state so that client apps
    can display appropriate messaging (e.g. "30 days remaining", "Trial
    expired — activate now").

    - ``active``:   License is active and has more than 7 days remaining.
    - ``expiring_soon``: License is active but has <= 7 days remaining.
    - ``expired``:  License has passed its expiry date (locked state).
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
    if status in (LicenseStatus.revoked, LicenseStatus.regenerated, LicenseStatus.paused):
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
    plan_tier: PlanTier = PlanTier.developer_trial
    max_devices: Optional[int] = Field(None, ge=1, le=1000)
    username: Optional[str] = Field(None, max_length=128)
    payment_txn_id: Optional[str] = Field(
        None, description="Payment gateway transaction ID (stub)"
    )
    notes: Optional[str] = Field(
        None, max_length=1024,
        description="Free-text notes for tester info, admin comments, etc. "
                    "MUST NOT contain scanned URLs, browsing history, or user messages.",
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
    name: Optional[str] = Field(None, max_length=256, description="User full name or registered email")


class RegenerateLicenseRequest(BaseModel):
    """Payload to regenerate one of the signed-in owner's license keys.

    Accepts either the original license key OR the owner's own email, which is
    enough if only one of their licenses can be regenerated.
    At least one identifier must be provided for lookup.
    """

    license_key: Optional[str] = Field(
        None, min_length=36, max_length=36,
        description="Original license key to regenerate (alternative to email)"
    )
    email: Optional[str] = Field(
        None, min_length=3, max_length=256,
        description="Email of the signed-in owner (alternative to license_key)"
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
    username: Optional[str] = None
    user_email: Optional[str] = None
    user_full_name: Optional[str] = None
    user_organization: Optional[str] = None
    user_country: Optional[str] = None
    payment_txn_id: Optional[str] = None
    trial_ip_address: Optional[str] = None
    activation_date: Optional[datetime] = None
    expiry_date: Optional[datetime] = None
    days_remaining: int = 0
    regeneration_count: int = 0
    regeneration_limit: int = 3
    notes: Optional[str] = None
    created_at: datetime


class ValidateLicenseResponse(BaseModel):
    """Result of a license validation request."""

    valid: bool
    status: LicenseStatus
    product_tier: Optional[ProductTier] = None
    plan_tier: str = "developer_trial"
    max_devices: int = 1
    active_devices: int = 0
    days_remaining: int = 0
    trial_state: TrialState = TrialState.unactivated
    message: str = ""

    @computed_field
    @property
    def state(self) -> str:
        """Map trial_state to a simple string for client compatibility.

        The browser extension expects a ``state`` field (string) rather than
        the ``trial_state`` enum. This computed field provides backward-compatible
        access serialised as ``state`` in the JSON response.
        """
        return self.trial_state.value



class GenerateLicenseResponse(BaseModel):
    """Result of a license generation request."""

    license_key: str
    product_tier: ProductTier
    status: LicenseStatus
    message: str = "License key generated successfully"
    activation_instructions: str = (
        "Use this key in the Phishtra app to activate your 30-day license. "
        "Go to Settings → Activate License → Enter Key. "
        "The 30-day trial starts when you first activate the key on a device."
    )



class ActivateLicenseResponse(BaseModel):
    """Result of a license activation request."""

    success: bool
    license_key: str
    product_tier: ProductTier
    plan_tier: str = "developer_trial"
    max_devices: int = 1
    active_devices: int = 0
    status: LicenseStatus
    days_remaining: int
    trial_state: TrialState = TrialState.unactivated
    message: str

    @computed_field
    @property
    def state(self) -> str:
        """Map trial_state to a simple string for client compatibility.

        The browser extension expects a ``state`` field (string) rather than
        the ``trial_state`` enum. This computed field provides backward-compatible
        access serialised as ``state`` in the JSON response.
        """
        return self.trial_state.value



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
    service: str = "phishtra-licensing"
    version: str = "0.1.0"


# ── Trial schemas ──────────────────────────────────────────────────────────


class TrialStartRequest(BaseModel):
    """Payload to start a server-side trial for a device."""

    device_fingerprint: str = Field(
        ..., min_length=1, max_length=512,
        description="Device fingerprint identifier (SHA-256 hashed before storage)",
    )


class TrialStartResponse(BaseModel):
    """Response from starting a trial — includes a signed JWT token."""

    trial_token: str = Field(
        ..., description="Signed JWT token encoding trial start/end dates and device fingerprint hash"
    )
    expires_at: datetime = Field(
        ..., description="ISO-8601 timestamp of when the trial expires"
    )
    days_remaining: int = Field(
        ..., ge=0, description="Whole days remaining in the trial period"
    )
    message: str = "Trial started successfully"


class TrialValidateRequest(BaseModel):
    """Payload to validate an existing trial token."""

    trial_token: str = Field(
        ..., min_length=1, description="Signed JWT trial token returned by /trials/start"
    )
    device_fingerprint: str = Field(
        ..., min_length=1, max_length=512,
        description="Device fingerprint identifier to verify against the token",
    )


class TrialValidateResponse(BaseModel):
    """Result of a trial validation request."""

    valid: bool
    days_remaining: int = Field(..., ge=0)
    state: str = Field(
        ..., description="trial_active or trial_expired"
    )
    message: str = ""

class TrialResponse(BaseModel):
    """Admin view of a trial."""
    id: int
    device_fingerprint_hash: str
    trial_start_date: datetime
    trial_end_date: datetime
    created_at: datetime
    is_expired: bool
    days_remaining: int
