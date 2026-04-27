# Tech Stack Decision: Licensing Service

**Date:** 2026-04-27
**Decision:** Python / FastAPI (async)

## Rationale

| Factor | FastAPI (Python) | Express (Node.js) |
|---|---|---|
| Team familiarity | Available | Available |
| Auto-generated OpenAPI | Built-in via `openapi()` | Requires `swagger-jsdoc` |
| Async DB support | SQLAlchemy 2.0 + asyncpg | Sequelize / Prisma |
| Type safety | Pydantic v2 | TypeScript (external) |
| Deployment simplicity | Single uvicorn process | Requires Node runtime |
| Dependencies installed | Already present | Would need `npm install` |

## Key Dependencies

- **FastAPI** — Web framework + auto OpenAPI docs
- **SQLAlchemy 2.0** — Async ORM with PostgreSQL
- **asyncpg** — High-performance async PostgreSQL driver
- **Pydantic v2** — Request/response validation
- **Alembic** — Database migrations
- **PyJWT** — Optional token-based admin auth
- **uvicorn** — ASGI server
- **pytest + httpx** — Testing

## Privacy & Security

- Service never receives scanned URLs, browsing history, or user messages
- Device fingerprints are hashed before storage (never raw hardware IDs)
- Secrets managed via environment variables, never committed to git
- Rate limiting on key generation and validation endpoints
- Audit logging for all license state changes
