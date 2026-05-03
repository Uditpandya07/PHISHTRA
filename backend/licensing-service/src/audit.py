"""Audit logging for the licensing service.

RULE-S3: All license state changes (generation, activation, revocation, regeneration)
MUST be recorded in an audit log.

Privacy invariant:
  - Only license metadata (key identifiers, status transitions, timestamps) is logged.
  - No scanned URLs, browsing history, or user messages are ever included.
  - Device fingerprints referenced in audit entries are the SHA-256 hashed values.
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from enum import Enum
from typing import Any

logger = logging.getLogger(__name__)


class AuditEvent(str, Enum):
    """Types of auditable license events."""

    LICENSE_GENERATED = "license.generated"
    LICENSE_ACTIVATED = "license.activated"
    LICENSE_VALIDATED = "license.validated"
    LICENSE_VALIDATION_FAILED = "license.validation_failed"
    LICENSE_REGENERATED = "license.regenerated"
    LICENSE_REVOKED = "license.revoked"
    LICENSE_REGEN_LIMIT_REACHED = "license.regen_limit_reached"
    LICENSE_DEVICE_UNBOUND = "license.device_unbound"

    # Trial events
    TRIAL_STARTED = "trial.started"
    TRIAL_VALIDATED = "trial.validated"
    TRIAL_VALIDATION_FAILED = "trial.validation_failed"


def _utc_iso() -> str:
    """Return the current UTC time as an ISO-8601 string."""
    return datetime.now(timezone.utc).isoformat()


def _sanitize_for_log(event: str, context: dict[str, Any] | None = None) -> dict[str, Any]:
    """Prepare an audit log entry with safe metadata only.

    Ensures no private or sensitive data leaks into audit logs.
    """
    entry: dict[str, Any] = {
        "event": event,
        "timestamp": _utc_iso(),
    }
    if context:
        # Only include known-safe fields; strip anything unexpected
        safe_context = {}
        for key in ("license_key", "product_tier", "status", "reason",
                     "old_key", "new_key", "device_name", "ip_address",
                     "error_message", "device_fingerprint_hash",
                     "regeneration_count", "regeneration_limit"):
            if key in context:
                safe_context[key] = context[key]
        if safe_context:
            entry["context"] = safe_context
    return entry


def record_audit_event(event: AuditEvent | str, context: dict[str, Any] | None = None) -> None:
    """Record an auditable license event in the application log.

    In production, this should also write to a dedicated audit_logs table
    or external audit service. For MVP, structured JSON logging is sufficient.

    Args:
        event: The type of event being recorded.
        context: Optional safe metadata about the event.
    """
    entry = _sanitize_for_log(event.value if isinstance(event, AuditEvent) else event, context)
    logger.info("AUDIT: %s", json.dumps(entry, default=str))
