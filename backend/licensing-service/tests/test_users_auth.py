"""End-to-end tests for user registration, CAPTCHA, OTP, sign in, password recovery, and account deletion."""

from __future__ import annotations

import re

import pytest
from httpx import AsyncClient


def _extract_captcha_code(svg: str) -> str:
    return "".join(re.findall(r">([A-Z0-9])</text>", svg))


@pytest.mark.asyncio
async def test_full_user_auth_lifecycle(client: AsyncClient) -> None:
    email = "alex.morgan@phishtra-test.com"
    pw_v1 = "StrongPass#2026"
    pw_v2 = "UpdatedPass#2027"
    pw_v3 = "RecoveredPass#2028"

    # 1. Fetch CAPTCHA and send registration OTP
    cap1 = (await client.get("/api/v1/users/captcha")).json()
    assert "<svg" in cap1["svg"]
    code1 = _extract_captcha_code(cap1["svg"])
    assert len(code1) == 6

    otp_resp = await client.post(
        "/api/v1/users/otp/send",
        json={
            "email": email,
            "purpose": "register",
            "captcha_id": cap1["challenge_id"],
            "captcha_answer": code1,
        },
    )
    assert otp_resp.status_code == 200
    reg_otp = otp_resp.json()["dev_otp_preview"]
    assert len(reg_otp) == 6

    # 2. Register user with fresh CAPTCHA + OTP + full profile fields
    cap2 = (await client.get("/api/v1/users/captcha")).json()
    code2 = _extract_captcha_code(cap2["svg"])
    reg_resp = await client.post(
        "/api/v1/users/register",
        json={
            "full_name": "Alex Morgan",
            "email": email,
            "phone": "+919876543210",
            "organization": "Acme Sec",
            "country": "India",
            "password": pw_v1,
            "confirm_password": pw_v1,
            "security_question": "What city were you born in?",
            "security_answer": "Pune",
            "accepted_terms": True,
            "otp_code": reg_otp,
            "captcha_id": cap2["challenge_id"],
            "captcha_answer": code2,
        },
    )
    assert reg_resp.status_code == 200
    token = reg_resp.json()["access_token"]
    assert token

    # 3. Sign in with CAPTCHA
    cap3 = (await client.get("/api/v1/users/captcha")).json()
    code3 = _extract_captcha_code(cap3["svg"])
    login_resp = await client.post(
        "/api/v1/users/login",
        json={
            "username": email,
            "password": pw_v1,
            "captcha_id": cap3["challenge_id"],
            "captcha_answer": code3,
        },
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 4. Read and update profile
    prof = (await client.get(f"/api/v1/users/{email}/profile", headers=headers)).json()
    assert prof["full_name"] == "Alex Morgan"
    assert prof["organization"] == "Acme Sec"
    assert prof["is_verified"] is True

    upd = await client.put(
        f"/api/v1/users/{email}/profile",
        headers=headers,
        json={"organization": "Acme Cyber Defense", "country": "United States"},
    )
    assert upd.status_code == 200
    assert upd.json()["organization"] == "Acme Cyber Defense"

    # 5. Change password (authenticated)
    chg = await client.post(
        "/api/v1/users/change-password",
        headers=headers,
        json={"current_password": pw_v1, "new_password": pw_v2, "confirm_password": pw_v2},
    )
    assert chg.status_code == 200

    # 6. Forgot password reset via OTP
    cap4 = (await client.get("/api/v1/users/captcha")).json()
    code4 = _extract_captcha_code(cap4["svg"])
    otp_reset = (
        await client.post(
            "/api/v1/users/otp/send",
            json={
                "email": email,
                "purpose": "reset_password",
                "captcha_id": cap4["challenge_id"],
                "captcha_answer": code4,
            },
        )
    ).json()["dev_otp_preview"]

    reset_resp = await client.post(
        "/api/v1/users/forgot-password/reset",
        json={
            "email": email,
            "otp_code": otp_reset,
            "new_password": pw_v3,
            "confirm_password": pw_v3,
        },
    )
    assert reset_resp.status_code == 200

    # 7. Login with recovered password & delete account via OTP
    login_v3 = await client.post("/api/v1/users/login", json={"username": email, "password": pw_v3})
    assert login_v3.status_code == 200
    headers_v3 = {"Authorization": f"Bearer {login_v3.json()['access_token']}"}

    cap5 = (await client.get("/api/v1/users/captcha")).json()
    code5 = _extract_captcha_code(cap5["svg"])
    otp_del = (
        await client.post(
            "/api/v1/users/otp/send",
            json={
                "email": email,
                "purpose": "delete_account",
                "captcha_id": cap5["challenge_id"],
                "captcha_answer": code5,
            },
        )
    ).json()["dev_otp_preview"]

    del_resp = await client.request(
        "DELETE",
        "/api/v1/users/account",
        headers=headers_v3,
        json={"password": pw_v3, "otp_code": otp_del, "confirmation_text": "DELETE"},
    )
    assert del_resp.status_code == 200

    # 8. Confirm user no longer exists
    after_del = await client.get(f"/api/v1/users/{email}/profile", headers=headers_v3)
    assert after_del.status_code == 401
