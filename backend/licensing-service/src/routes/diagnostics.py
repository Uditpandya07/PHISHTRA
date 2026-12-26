from __future__ import annotations

import hashlib
import json
import os
import smtplib
import time
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from src.auth import AdminRole, require_role
from src.database import get_session, init_db
from src.models import DeveloperTrialClaim, License, SupportTicket, User

router = APIRouter(prefix="/api/v1/admin/diagnostics", tags=["diagnostics"])

# Never leave the server, not even for admins.
_SECRET_COLUMNS = {"password_hash", "security_answer_hash"}


@router.get(
    "/run",
    summary="Run real system diagnostics",
    description="Performs live checks on database connectivity, schema tables, WASM binary, release ZIP, rulepacks, SMTP mailer, and security guards.",
)
async def run_diagnostics(
    session: AsyncSession = Depends(get_session),
    _admin=Depends(require_role(AdminRole.ADMIN)),
) -> dict[str, Any]:
    checks: list[dict[str, Any]] = []
    workspace_root = Path(__file__).resolve().parent.parent.parent.parent.parent
    backend_root = Path(__file__).resolve().parent.parent.parent

    # 1. Database Connectivity & Latency
    db_start = time.time()
    try:
        await session.execute(text("SELECT 1"))
        lic_count = (await session.execute(select(func.count(License.id)))).scalar() or 0
        usr_count = (await session.execute(select(func.count(User.id)))).scalar() or 0
        db_latency = int((time.time() - db_start) * 1000)
        checks.append({
            "id": "t_db_conn",
            "name": "Database Engine Connectivity",
            "category": "Database",
            "status": "passed",
            "latency": db_latency,
            "details": f"SQLite connected in {db_latency}ms ({usr_count} users, {lic_count} licenses).",
        })
    except Exception as e:
        checks.append({
            "id": "t_db_conn",
            "name": "Database Engine Connectivity",
            "category": "Database",
            "status": "failed",
            "details": f"Database connection failed: {e}",
        })

    # 2. Schema & Core Tables Integrity
    try:
        for tbl in ("licenses", "users", "developer_trial_claims", "support_tickets"):
            await session.execute(text(f"SELECT 1 FROM {tbl} LIMIT 1"))
        checks.append({
            "id": "t_db_mig",
            "name": "Relational Schema & Tables",
            "category": "Database",
            "status": "passed",
            "details": "All 4 core tables (licenses, users, developer_trial_claims, support_tickets) verified.",
        })
    except Exception as e:
        checks.append({
            "id": "t_db_mig",
            "name": "Relational Schema & Tables",
            "category": "Database",
            "status": "failed",
            "details": f"Schema verification failed: {e}",
            "remediation": {"label": "Initialize Missing Tables", "actionId": "fix_db_mig"},
        })

    # 3. Rust WASM Detection Core Binary
    wasm_path = workspace_root / "apps" / "browser-extension" / "dist" / "wasm" / "pg_core_bg.wasm"
    if wasm_path.is_file():
        wasm_bytes = wasm_path.read_bytes()
        sha = hashlib.sha256(wasm_bytes).hexdigest()[:16]
        kb = round(len(wasm_bytes) / 1024, 1)
        checks.append({
            "id": "t_wasm_core",
            "name": "Rust-WASM Detection Core",
            "category": "Engine",
            "status": "passed",
            "details": f"pg_core_bg.wasm verified ({kb} KB, SHA256: {sha}...).",
        })
    else:
        checks.append({
            "id": "t_wasm_core",
            "name": "Rust-WASM Detection Core",
            "category": "Engine",
            "status": "failed",
            "details": f"Compiled WASM binary missing at {wasm_path}",
        })

    # 4. Authenticated Extension Release ZIP
    zip_path = backend_root / "releases" / "phishtra-chrome.zip"
    if zip_path.is_file():
        size_mb = round(zip_path.stat().st_size / (1024 * 1024), 2)
        checks.append({
            "id": "t_ext_bundle",
            "name": "Authenticated Extension Package",
            "category": "Distribution",
            "status": "passed",
            "details": f"Private release ZIP ready at releases/phishtra-chrome.zip ({size_mb} MB).",
        })
    else:
        checks.append({
            "id": "t_ext_bundle",
            "name": "Authenticated Extension Package",
            "category": "Distribution",
            "status": "failed",
            "details": "Private release package backend/licensing-service/releases/phishtra-chrome.zip not found.",
        })

    # 5. Threat Rulepacks JSON Integrity
    rule_files = [
        workspace_root / "rulepacks" / "samples" / "base-rules.json",
        workspace_root / "apps" / "browser-extension" / "assets" / "packs" / "sample-rules.json",
    ]
    total_rules = 0
    invalid_rules: list[str] = []
    for rf in rule_files:
        if not rf.is_file():
            invalid_rules.append(f"Missing {rf.name}")
            continue
        try:
            parsed = json.loads(rf.read_text(encoding="utf-8"))
            total_rules += len(parsed.get("rules", []))
        except Exception as exc:
            invalid_rules.append(f"{rf.name}: {exc}")

    if not invalid_rules:
        checks.append({
            "id": "t_rulepacks",
            "name": "Threat Rulepacks & Signatures",
            "category": "Engine",
            "status": "passed",
            "details": f"Validated {len(rule_files)} rulepack files containing {total_rules} active detection rules.",
        })
    else:
        checks.append({
            "id": "t_rulepacks",
            "name": "Threat Rulepacks & Signatures",
            "category": "Engine",
            "status": "failed",
            "details": "Rulepack validation errors: " + "; ".join(invalid_rules),
        })

    # 6. SMTP Mailer Configuration & Reachability
    smtp_host = (os.getenv("PG_LICENSING_SMTP_HOST") or os.getenv("SMTP_HOST") or "").strip()
    smtp_port = int((os.getenv("PG_LICENSING_SMTP_PORT") or os.getenv("SMTP_PORT") or "587").strip())
    smtp_user = (os.getenv("PG_LICENSING_SMTP_USER") or os.getenv("SMTP_USER") or "").strip()
    if not smtp_host:
        checks.append({
            "id": "t_smtp_health",
            "name": "SMTP Support Mailer",
            "category": "Communications",
            "status": "warning",
            "details": "SMTP_HOST not set in environment. Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS to send direct admin emails.",
        })
    else:
        t0 = time.time()
        try:
            if smtp_port == 465:
                with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=5) as srv:
                    srv.noop()
            else:
                with smtplib.SMTP(smtp_host, smtp_port, timeout=5) as srv:
                    srv.ehlo()
            lat = int((time.time() - t0) * 1000)
            checks.append({
                "id": "t_smtp_health",
                "name": "SMTP Support Mailer",
                "category": "Communications",
                "status": "passed",
                "latency": lat,
                "details": f"Connected to {smtp_host}:{smtp_port} ({smtp_user or 'anonymous'}) in {lat}ms.",
            })
        except Exception as exc:
            checks.append({
                "id": "t_smtp_health",
                "name": "SMTP Support Mailer",
                "category": "Communications",
                "status": "failed",
                "details": f"SMTP connection to {smtp_host}:{smtp_port} failed: {exc}",
            })

    # 7. Trial IP Guard & Support Queue Health
    try:
        claims_count = (await session.execute(select(func.count(DeveloperTrialClaim.id)))).scalar() or 0
        open_tickets = (
            await session.execute(select(func.count(SupportTicket.id)).where(SupportTicket.status == "open"))
        ).scalar() or 0
        checks.append({
            "id": "t_auth_security",
            "name": "IP Trial Guard & Support Queue",
            "category": "Security",
            "status": "passed",
            "details": f"IP anti-abuse guard active ({claims_count} trial claim(s) logged); {open_tickets} open support ticket(s).",
        })
    except Exception as exc:
        checks.append({
            "id": "t_auth_security",
            "name": "IP Trial Guard & Support Queue",
            "category": "Security",
            "status": "failed",
            "details": str(exc),
        })

    return {"status": "completed", "checks": checks}


@router.post(
    "/fix",
    summary="Execute diagnostic remediation",
)
async def fix_diagnostics(
    payload: dict[str, Any],
    _admin=Depends(require_role(AdminRole.ADMIN)),
) -> dict[str, Any]:
    action_id = payload.get("actionId")
    if action_id == "fix_db_mig":
        await init_db()
        return {
            "success": True,
            "logs": [
                "Executing SQLAlchemy create_all schema synchronization...",
                "Verified licenses, users, developer_trial_claims, and support_tickets tables.",
            ],
        }

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Unknown or non-automatable actionId: {action_id}",
    )


@router.get(
    "/db-tables",
    summary="Inspect database tables (Admin DBMS view)",
    description="Returns table schemas, row counts, and recent rows for the Admin Portal Database Explorer.",
)
async def get_db_tables(
    session: AsyncSession = Depends(get_session),
    _admin=Depends(require_role(AdminRole.ADMIN)),
) -> dict[str, Any]:
    """Return read-only table snapshots for the Admin DBMS Explorer."""
    table_names = ["users", "licenses", "developer_trial_claims", "support_tickets"]
    result: list[dict[str, Any]] = []

    for tbl in table_names:
        try:
            count_res = await session.execute(text(f"SELECT COUNT(*) FROM {tbl}"))
            total = int(count_res.scalar() or 0)
            rows_res = await session.execute(text(f"SELECT * FROM {tbl} LIMIT 50"))
            cols = [c for c in rows_res.keys() if c not in _SECRET_COLUMNS]
            rows = []
            for r in rows_res.mappings().all():
                rows.append({c: (str(r[c]) if r[c] is not None else None) for c in cols})
            result.append({"name": tbl, "count": total, "columns": cols, "rows": rows})
        except Exception as exc:
            result.append({"name": tbl, "count": 0, "columns": [], "rows": [], "error": str(exc)})

    return {"tables": result}
