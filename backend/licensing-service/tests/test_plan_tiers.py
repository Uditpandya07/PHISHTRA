"""Tests for 3-tier plan separation (developer_trial / pro_shield / enterprise_fleet) and multi-device enforcement."""

from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from src.database import async_session_factory, init_db
from src.main import app
from src.schemas import (
    ActivateLicenseRequest,
    GenerateLicenseRequest,
    PlanTier,
    ProductTier,
    UnbindLicenseRequest,
    ValidateLicenseRequest,
)
from src.services.license_service import (
    activate_license,
    generate_license,
    unbind_device,
    validate_license,
)


@pytest.mark.asyncio
async def test_developer_trial_1_device_vs_pro_shield_5_devices():
    await init_db()
    async with async_session_factory() as session:
        # 1. Developer trial: 1 device max
        trial_gen = await generate_license(
            GenerateLicenseRequest(
                product_tier=ProductTier.browser,
                plan_tier=PlanTier.developer_trial,
                max_devices=1,
            ),
            session,
        )
        act1 = await activate_license(
            ActivateLicenseRequest(
                license_key=trial_gen.license_key,
                device_fingerprint="dev-trial-fp-1",
                device_name="Chrome-1",
            ),
            session,
        )
        assert act1.success is True
        assert act1.plan_tier == "developer_trial"
        assert act1.max_devices == 1
        assert act1.active_devices == 1

        act2 = await activate_license(
            ActivateLicenseRequest(
                license_key=trial_gen.license_key,
                device_fingerprint="dev-trial-fp-2",
                device_name="Chrome-2",
            ),
            session,
        )
        assert act2.success is False
        assert "Device mismatch" in act2.message

        # 2. Pro Shield: 5 devices max
        pro_gen = await generate_license(
            GenerateLicenseRequest(
                product_tier=ProductTier.browser,
                plan_tier=PlanTier.pro_shield,
            ),
            session,
        )
        for idx in range(1, 6):
            res = await activate_license(
                ActivateLicenseRequest(
                    license_key=pro_gen.license_key,
                    device_fingerprint=f"pro-fp-{idx}",
                    device_name=f"Device-{idx}",
                ),
                session,
            )
            assert res.success is True
            assert res.plan_tier == "pro_shield"
            assert res.max_devices == 5
            assert res.active_devices == idx

            val = await validate_license(
                ValidateLicenseRequest(
                    license_key=pro_gen.license_key,
                    device_fingerprint=f"pro-fp-{idx}",
                ),
                session,
            )
            assert val.valid is True
            assert val.max_devices == 5
            assert val.active_devices == idx

        # 6th device rejected
        over = await activate_license(
            ActivateLicenseRequest(
                license_key=pro_gen.license_key,
                device_fingerprint="pro-fp-6",
                device_name="Device-6",
            ),
            session,
        )
        assert over.success is False
        assert "5/5" in over.message

        # Unbind resets slots cleanly
        ub = await unbind_device(
            UnbindLicenseRequest(license_key=pro_gen.license_key, reason="test reset"),
            session,
        )
        assert ub.success is True
        rebind = await activate_license(
            ActivateLicenseRequest(
                license_key=pro_gen.license_key,
                device_fingerprint="pro-fp-6",
                device_name="Device-6",
            ),
            session,
        )
        assert rebind.success is True
        assert rebind.active_devices == 1


@pytest.mark.asyncio
async def test_checkout_session_requires_auth_and_stripe_config():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        resp = await client.post(
            "/api/v1/payment/create-checkout-session",
            json={
                "plan_tier": "pro_shield",
                "billing_cycle": "annual",
                "success_url": "http://localhost:5173/#/portal",
                "cancel_url": "http://localhost:5173/#/pricing",
            },
        )
        assert resp.status_code == 401
