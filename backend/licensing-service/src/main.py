"""FastAPI application entry point for the Phishtra Licensing Service.

Privacy invariant:
  - This service processes ONLY license metadata (license keys, hashed device
    fingerprints, activation timestamps, payment transaction IDs).
  - No scanned URLs, browsing history, or user message data is ever accepted,
    processed, logged, or stored by this service.
"""

from __future__ import annotations

import logging
import time
import uuid
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

import uvicorn

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware


from src.config import settings
from src.database import init_db
from src.rate_limit import limiter
from src.routes.analytics import router as analytics_router
from src.routes.auth_routes import router as auth_router
from src.routes.health import router as health_router
from src.routes.licenses import router as licenses_router
from src.routes.payment import router as payment_router
from src.routes.trials import router as trials_router
from src.routes.diagnostics import router as diagnostics_router
from src.routes.users import router as users_router
from src.routes.audit import router as audit_router
from src.routes.support import router as support_router

# ── Logging ────────────────────────────────────────────────────────────────

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


# ── Lifespan ───────────────────────────────────────────────────────────────


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    """Initialize and clean up resources on application startup/shutdown."""
    logger.info("Initializing database...")
    await init_db()
    logger.info("Database initialized successfully")
    yield
    logger.info("Shutting down licensing service")


# ── App ────────────────────────────────────────────────────────────────────

app = FastAPI(
    title="Phishtra Licensing API",
    description=(
        "License key generation, validation, device binding, regeneration, "
        "and admin management for Phishtra anti-phishing products.\n\n"
        "**Privacy:** This service handles only license metadata. "
        "No scanned URLs, browsing history, or user messages are ever processed."
    ),
    version="0.1.0",
    docs_url="/docs",
    redoc_url="/redoc",
    contact={
        "name": "Phishtra",
        "url": "https://phishtra.example.com",
    },
    lifespan=lifespan,
)

# ── Middleware ──────────────────────────────────────────────────────────────

@app.middleware("http")
async def enterprise_security_and_tracing_middleware(request: Request, call_next):
    """Attach X-Request-ID, timing metrics, and OWASP security headers."""
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    start = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)

    response.headers["X-Request-ID"] = request_id
    response.headers["X-Process-Time-Ms"] = str(elapsed_ms)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://phishtra.amplify.app",
    ],
    allow_origin_regex=r"https://.*\.amplifyapp\.com",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(SlowAPIMiddleware)

# Set up rate-limit error handler
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)  # type: ignore[arg-type]


# ── Global exception handler ───────────────────────────────────────────────


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Catch unhandled exceptions and return a safe error response."""
    logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred"},
    )



# ── Router registration ────────────────────────────────────────────────────

app.include_router(analytics_router)
app.include_router(auth_router)
app.include_router(health_router)
app.include_router(licenses_router)
app.include_router(payment_router)
app.include_router(trials_router)
app.include_router(diagnostics_router)
app.include_router(users_router)
app.include_router(audit_router)
app.include_router(support_router)
# ── Entry point ────────────────────────────────────────────────────────────


def main() -> None:
    """Run the application via uvicorn."""
    uvicorn.run(
        "src.main:app",
        host=settings.host,
        port=settings.port,
        log_level=settings.log_level.lower(),
        reload=False,
        proxy_headers=False,  # Only src/client_ip.py decides which proxies to believe.
    )


if __name__ == "__main__":
    main()
