"""Tests for the license management endpoints.

Privacy invariant: these tests verify that only license metadata is processed.
No URLs, browsing history, or user messages appear in any test payload.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from src.models import License, User

from .conftest import ADMIN_HEADERS, auth_headers

# Mark all test methods in this module as asyncio-compatible
pytestmark = pytest.mark.asyncio


# ── Helper ─────────────────────────────────────────────────────────────────


async def _generate_key(
    client: AsyncClient, tier: str = "browser", owner: User | None = None
) -> str:
    """Create a license key and return its key string."""
    response = await client.post(
        "/api/v1/licenses/generate",
        json={"product_tier": tier, "username": owner.username if owner else None},
        headers=ADMIN_HEADERS,
    )
    assert response.status_code == 200
    return response.json()["license_key"]



# ── Generate ───────────────────────────────────────────────────────────────


class TestGenerateLicense:
    async def test_generate_browser_tier(self, client: AsyncClient) -> None:
        """Should generate a browser tier license key."""
        response = await client.post(
            "/api/v1/licenses/generate",
            json={"product_tier": "browser"},
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 200
        data = response.json()
        assert data["product_tier"] == "browser"
        assert data["status"] == "active"
        assert len(data["license_key"]) == 36  # UUID length

    async def test_generate_android_tier(self, client: AsyncClient) -> None:
        """Should generate an android tier license key."""
        response = await client.post(
            "/api/v1/licenses/generate",
            json={"product_tier": "android"},
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 200
        assert response.json()["product_tier"] == "android"

    async def test_generate_with_payment_txn_id(self, client: AsyncClient) -> None:
        """Should accept an optional payment transaction ID."""
        response = await client.post(
            "/api/v1/licenses/generate",
            json={
                "product_tier": "desktop",
                "payment_txn_id": "txn_test_12345",
            },
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 200
        assert response.json()["product_tier"] == "desktop"

    async def test_generate_invalid_tier(self, client: AsyncClient) -> None:
        """Should reject an invalid product tier."""
        response = await client.post(
            "/api/v1/licenses/generate",
            json={"product_tier": "invalid_tier"},
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 422  # Validation error

    async def test_generate_with_notes(self, client: AsyncClient) -> None:
        """L4.2: Should accept optional notes field during generation."""
        response = await client.post(
            "/api/v1/licenses/generate",
            json={
                "product_tier": "browser",
                "notes": "Tester: Alice <alice@example.com>",
            },
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 200
        data = response.json()
        assert data["product_tier"] == "browser"
        assert data["status"] == "active"
        assert len(data["license_key"]) == 36

        # Verify notes appear in the admin list response
        list_response = await client.get("/api/v1/licenses", headers=ADMIN_HEADERS)
        assert list_response.status_code == 200
        licenses = list_response.json()
        lic = next(l for l in licenses if l["license_key"] == data["license_key"])
        assert lic["notes"] == "Tester: Alice <alice@example.com>"

    async def test_generate_without_notes(self, client: AsyncClient) -> None:
        """L4.2: Should allow generation without notes (backward compatible)."""
        response = await client.post(
            "/api/v1/licenses/generate",
            json={"product_tier": "browser"},
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 200
        data = response.json()
        assert data["product_tier"] == "browser"

        # Verify notes is null in the admin list response
        list_response = await client.get("/api/v1/licenses", headers=ADMIN_HEADERS)
        assert list_response.status_code == 200
        licenses = list_response.json()
        lic = next(l for l in licenses if l["license_key"] == data["license_key"])
        assert lic["notes"] is None

    async def test_generate_notes_max_length(self, client: AsyncClient) -> None:
        """L4.2: Should reject notes exceeding 1024 characters."""
        long_notes = "x" * 1025
        response = await client.post(
            "/api/v1/licenses/generate",
            json={
                "product_tier": "browser",
                "notes": long_notes,
            },
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 422  # Validation error



# ── Validate ───────────────────────────────────────────────────────────────


class TestValidateLicense:
    async def test_validate_nonexistent_key(self, client: AsyncClient) -> None:
        """Should return invalid for a key that does not exist."""
        response = await client.post(
            "/api/v1/licenses/validate",
            json={
                "license_key": "00000000-0000-0000-0000-000000000000",
                "device_fingerprint": "test-device-fp",
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert data["valid"] is False
        assert data["message"] == "License key not found"

    async def test_validate_unactivated_key(self, client: AsyncClient) -> None:
        """Should validate an unactivated key (no device binding check)."""
        key = await _generate_key(client)
        response = await client.post(
            "/api/v1/licenses/validate",
            json={
                "license_key": key,
                "device_fingerprint": "any-device",
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert data["valid"] is True

    async def test_validate_after_activation(self, client: AsyncClient) -> None:
        """Should validate an activated key on the same device."""
        key = await _generate_key(client)
        # Activate
        await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "my-device-fp",
                "device_name": "Test Phone",
            },
        )
        # Validate with same device
        response = await client.post(
            "/api/v1/licenses/validate",
            json={
                "license_key": key,
                "device_fingerprint": "my-device-fp",
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert data["valid"] is True
        assert data["days_remaining"] > 0

    async def test_validate_device_mismatch(self, client: AsyncClient) -> None:
        """Should reject validation from a different device."""
        key = await _generate_key(client)
        # Activate on device A
        await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "device-a-fp",
            },
        )
        # Validate from device B
        response = await client.post(
            "/api/v1/licenses/validate",
            json={
                "license_key": key,
                "device_fingerprint": "device-b-fp",
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert data["valid"] is False
        assert "fingerprint mismatch" in data["message"].lower()


# ── Activate ───────────────────────────────────────────────────────────────


class TestActivateLicense:
    async def test_activate_first_time(self, client: AsyncClient) -> None:
        """Should activate a license on first use."""
        key = await _generate_key(client)
        response = await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "new-device-fp",
                "device_name": "My Laptop",
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["status"] == "active"
        assert data["days_remaining"] == 30

    async def test_activate_already_bound_same_device(
        self, client: AsyncClient
    ) -> None:
        """Should allow re-activation on the same device."""
        key = await _generate_key(client)
        # First activation
        await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "same-device",
            },
        )
        # Second activation same device
        response = await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "same-device",
            },
        )
        assert response.status_code == 200
        assert response.json()["success"] is True

    async def test_activate_device_mismatch(self, client: AsyncClient) -> None:
        """Should reject activation from a different device."""
        key = await _generate_key(client)
        # First activation
        await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "device-1",
            },
        )
        # Second activation different device
        response = await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "device-2",
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is False
        assert "device mismatch" in data["message"].lower()

    async def test_activate_nonexistent_key(self, client: AsyncClient) -> None:
        """Should return failure for a non-existent key."""
        response = await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": "00000000-0000-0000-0000-000000000000",
                "device_fingerprint": "some-device",
            },
        )
        assert response.status_code == 200
        assert response.json()["success"] is False


class TestLastDay:
    """The apps lock the scanner at 0 days, so a day that has begun has to count."""

    @staticmethod
    async def _use(client: AsyncClient, session: AsyncSession, hours_left: float) -> tuple[dict, dict]:
        """Activate and validate a license that ends in the given number of hours."""
        end = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=hours_left)
        license_ = License(
            license_key=License.generate_license_key(), product_tier="browser", expiry_date=end
        )
        session.add(license_)
        await session.flush()
        request = {"license_key": license_.license_key, "device_fingerprint": "laptop"}
        activated = await client.post("/api/v1/licenses/activate", json=request)
        validated = await client.post("/api/v1/licenses/validate", json=request)
        return activated.json(), validated.json()

    @pytest.mark.parametrize("hours_left, days", [(1, 1), (23, 1), (25, 2)])
    async def test_license_works_until_it_ends(
        self, client: AsyncClient, test_session: AsyncSession, hours_left: float, days: int
    ) -> None:
        activated, validated = await self._use(client, test_session, hours_left)

        assert (activated["success"], validated["valid"]) == (True, True)
        for answer in (activated, validated):
            assert (answer["days_remaining"], answer["state"]) == (days, "expiring_soon")

    @pytest.mark.parametrize("hours_left", [-1, -50])
    async def test_license_has_no_days_left_once_it_ended(
        self, client: AsyncClient, test_session: AsyncSession, hours_left: float
    ) -> None:
        activated, validated = await self._use(client, test_session, hours_left)

        assert (activated["days_remaining"], activated["state"]) == (0, "expired")
        assert (validated["valid"], validated["days_remaining"]) == (False, 0)


# ── Regenerate ─────────────────────────────────────────────────────────────


@pytest.mark.usefixtures("clears_database")
class TestRegenerateLicense:
    async def test_regenerate_creates_new_key(self, client: AsyncClient, owner: User) -> None:
        """Should create a new key and mark old as regenerated."""
        key = await _generate_key(client, owner=owner)
        # Activate first
        await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "user-device",
            },
        )
        # Regenerate
        response = await client.post(
            "/api/v1/licenses/regenerate",
            json={"email": owner.email},
            headers=auth_headers(owner),
        )
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["new_license_key"] is not None
        assert len(data["new_license_key"]) == 36

        # Old key should now be invalid
        validate_response = await client.post(
            "/api/v1/licenses/validate",
            json={
                "license_key": key,
                "device_fingerprint": "user-device",
            },
        )
        assert validate_response.json()["valid"] is False

        # New key should be valid
        validate_new = await client.post(
            "/api/v1/licenses/validate",
            json={
                "license_key": data["new_license_key"],
                "device_fingerprint": "user-device",
            },
        )
        assert validate_new.json()["valid"] is True

    async def test_regenerate_nonexistent_email(self, client: AsyncClient, owner: User) -> None:
        """Should handle case where no eligible license found."""
        response = await client.post(
            "/api/v1/licenses/regenerate",
            json={"email": "nobody@example.com"},
            headers=auth_headers(owner),
        )
        assert response.status_code == 200
        assert response.json()["success"] is False

    # ── S6_5-T6: Regenerate by license_key ──────────────────────────────────

    async def test_regenerate_by_license_key(self, client: AsyncClient, owner: User) -> None:
        """S6_5-T6: Should regenerate using the original license key."""
        key = await _generate_key(client, owner=owner)
        await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "user-device",
            },
        )
        # Regenerate by license_key
        response = await client.post(
            "/api/v1/licenses/regenerate",
            json={"license_key": key},
            headers=auth_headers(owner),
        )
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["new_license_key"] is not None

        # Old key should now be invalid (regenerated status)
        validate_old = await client.post(
            "/api/v1/licenses/validate",
            json={
                "license_key": key,
                "device_fingerprint": "user-device",
            },
        )
        assert validate_old.json()["valid"] is False
        assert validate_old.json()["status"] == "regenerated"

        # New key should be valid
        validate_new = await client.post(
            "/api/v1/licenses/validate",
            json={
                "license_key": data["new_license_key"],
                "device_fingerprint": "user-device",
            },
        )
        assert validate_new.json()["valid"] is True

    async def test_regenerate_by_license_key_nonexistent(
        self, client: AsyncClient, owner: User
    ) -> None:
        """S6_5-T6: Should fail gracefully for a non-existent license_key."""
        response = await client.post(
            "/api/v1/licenses/regenerate",
            json={"license_key": "00000000-0000-0000-0000-000000000000"},
            headers=auth_headers(owner),
        )
        assert response.status_code == 200
        assert response.json()["success"] is False

    async def test_regenerate_enforces_limit_by_key(self, client: AsyncClient, owner: User) -> None:
        """S6_5-T6: Should enforce the regeneration limit when using license_key."""
        # Generate and activate
        key = await _generate_key(client, owner=owner)
        await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "user-device",
            },
        )
        # Regenerate 3 times (hitting the default limit of 3)
        final_new_key = None
        for i in range(3):
            response = await client.post(
                "/api/v1/licenses/regenerate",
                json={"license_key": key if i == 0 else final_new_key},
                headers=auth_headers(owner),
            )
            assert response.status_code == 200
            data = response.json()
            assert data["success"] is True
            final_new_key = data["new_license_key"]

        # 4th regeneration should fail (limit exhausted)
        response = await client.post(
            "/api/v1/licenses/regenerate",
            json={"license_key": final_new_key},
            headers=auth_headers(owner),
        )
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is False
        assert "limit" in data["message"].lower()


# ── Revoke ─────────────────────────────────────────────────────────────────


class TestRevokeLicense:
    async def test_revoke_active_key(self, client: AsyncClient) -> None:
        """Should revoke an active license."""
        key = await _generate_key(client)
        response = await client.post(
            "/api/v1/licenses/revoke",
            json={"license_key": key, "reason": "Fraud detection"},
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 200
        assert response.json()["success"] is True

        # Revoked key should not validate
        validate_response = await client.post(
            "/api/v1/licenses/validate",
            json={
                "license_key": key,
                "device_fingerprint": "any-device",
            },
        )
        assert validate_response.json()["valid"] is False
        assert validate_response.json()["status"] == "revoked"

    async def test_revoke_nonexistent_key(self, client: AsyncClient) -> None:
        """Should return failure for a non-existent key."""
        response = await client.post(
            "/api/v1/licenses/revoke",
            json={
                "license_key": "00000000-0000-0000-0000-000000000000",
            },
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 200
        assert response.json()["success"] is False


# ── S6_5-T5: Unbind device (admin override) ───────────────────────────────


class TestUnbindDevice:
    async def test_unbind_activated_license(self, client: AsyncClient) -> None:
        """S6_5-T5: Should unbind a device from an activated license."""
        key = await _generate_key(client)
        # Activate on device
        await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "device-a-fp",
                "device_name": "Device A",
            },
        )
        # Unbind the device
        response = await client.post(
            "/api/v1/licenses/unbind",
            json={
                "license_key": key,
                "reason": "Lost device — user requested override",
            },
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["license_key"] == key

        # After unbind, the same device can activate on a new fingerprint
        activate_response = await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "device-b-fp",
                "device_name": "Device B",
            },
        )
        assert activate_response.status_code == 200
        assert activate_response.json()["success"] is True

    async def test_unbind_clears_device_name(self, client: AsyncClient) -> None:
        """S6_5-T5: Should clear the device_name after unbind."""
        key = await _generate_key(client)
        await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "device-fp",
                "device_name": "My Laptop",
            },
        )
        response = await client.post(
            "/api/v1/licenses/unbind",
            json={
                "license_key": key,
                "reason": "Upgraded to new laptop",
            },
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 200
        assert response.json()["success"] is True

        # Verify via admin list that device_name is cleared
        list_response = await client.get("/api/v1/licenses", headers=ADMIN_HEADERS)
        assert list_response.status_code == 200
        licenses = list_response.json()
        lic = next(l for l in licenses if l["license_key"] == key)
        assert lic["device_name"] is None
        assert lic["device_fingerprint_hash"] is None

    async def test_unbind_nonexistent_key(self, client: AsyncClient) -> None:
        """S6_5-T5: Should fail for a non-existent license key."""
        response = await client.post(
            "/api/v1/licenses/unbind",
            json={
                "license_key": "00000000-0000-0000-0000-000000000000",
                "reason": "Testing",
            },
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is False
        assert "not found" in data["message"].lower()

    async def test_unbind_revoked_key(self, client: AsyncClient) -> None:
        """S6_5-T5: Should fail for a revoked license."""
        key = await _generate_key(client)
        # Revoke first
        await client.post(
            "/api/v1/licenses/revoke",
            json={"license_key": key, "reason": "Fraud"},
            headers=ADMIN_HEADERS,
        )
        # Attempt unbind
        response = await client.post(
            "/api/v1/licenses/unbind",
            json={
                "license_key": key,
                "reason": "Testing",
            },
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 200
        assert response.json()["success"] is False
        assert "revoked" in response.json()["message"].lower()

    @pytest.mark.usefixtures("clears_database")
    async def test_unbind_regenerated_key(self, client: AsyncClient, owner: User) -> None:
        """S6_5-T5: Should fail for a regenerated (old) license."""
        key = await _generate_key(client, owner=owner)
        await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "device-fp",
            },
        )
        # Regenerate
        regen_response = await client.post(
            "/api/v1/licenses/regenerate",
            json={"license_key": key},
            headers=auth_headers(owner),
        )
        assert regen_response.json()["success"] is True
        old_key = key  # key is now regenerated

        # Attempt unbind on the old (regenerated) key
        response = await client.post(
            "/api/v1/licenses/unbind",
            json={
                "license_key": old_key,
                "reason": "Testing",
            },
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 200
        assert response.json()["success"] is False
        assert "regenerated" in response.json()["message"].lower()

    async def test_unbind_requires_admin_key(self, client: AsyncClient) -> None:
        """S6_5-T5: Should require admin key to unbind."""
        key = await _generate_key(client)
        response = await client.post(
            "/api/v1/licenses/unbind",
            json={
                "license_key": key,
                "reason": "Testing",
            },
            # No ADMIN_HEADERS
        )
        assert response.status_code == 401  # Unauthorized

    async def test_unbind_no_binding(self, client: AsyncClient) -> None:
        """S6_5-T5: Should fail if license has no active device binding."""
        key = await _generate_key(client)
        # Do NOT activate — license has no device binding
        response = await client.post(
            "/api/v1/licenses/unbind",
            json={
                "license_key": key,
                "reason": "Testing",
            },
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is False
        assert "no active device binding" in data["message"].lower()

    async def test_unbind_missing_reason(self, client: AsyncClient) -> None:
        """S6_5-T5: Should reject unbind without a reason."""
        key = await _generate_key(client)
        response = await client.post(
            "/api/v1/licenses/unbind",
            json={"license_key": key},
            headers=ADMIN_HEADERS,
        )
        assert response.status_code == 422  # Validation error


# ── List ───────────────────────────────────────────────────────────────────


class TestListLicenses:
    async def test_list_licenses_empty(self, client: AsyncClient) -> None:
        """Should return an empty list when no licenses exist."""
        response = await client.get("/api/v1/licenses", headers=ADMIN_HEADERS)
        assert response.status_code == 200
        assert response.json() == []

    async def test_list_licenses_with_data(self, client: AsyncClient) -> None:
        """Should return licenses after generation."""
        await _generate_key(client, "browser")
        await _generate_key(client, "android")
        response = await client.get("/api/v1/licenses", headers=ADMIN_HEADERS)
        assert response.status_code == 200
        data = response.json()
        assert len(data) == 2
