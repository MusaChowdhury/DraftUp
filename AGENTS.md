# AGENTS.md — Repository Context & Engineering Notes

- **Project:** DraftUp
- **Original Author:** Musa Chowdhury ([@MusaChowdhury](https://github.com/MusaChowdhury))
- **Repository:** https://github.com/MusaChowdhury/DraftUp
- **License:** MIT (Educational & reference use only; shared as-is)
- **Timeline:** Built and internally tested around **January 2026**; shared **as-is** without active Upwork API credentials for live re-testing.
- **Note:** Mostly AI-generated codebase.

---

## 1. Repository Layout

- `draftup.sh` — State-aware interactive Bash launcher for Debian/Ubuntu (`Deployment Mode`, `Only Infra Mode`, `Stop / Reset`).
- `infrastructure/` — Docker Compose files (`docker-compose.dev.yml` for host-bound local infra, `docker-compose.prod.yml` for internal-only `draft_up_network` infra) and `.env.example`.
- `backend/` — Python `3.13.11` (`uv`) + FastAPI application:
  - `app.py` / `main.py` — FastAPI entrypoint, `/alive` probe, `/logs/get/token` + `/logs/realtime` WebSocket log streaming.
  - `shared/` — Environment config, SQLModel/PostgreSQL (`pgvector`) + Redis clients, distributed lock helper (`get_redis_lock`), and ring-buffered UTC logger.
  - `user/` — `admin` / `user` RBAC, Argon2 password hashing (`pwdlib`), HS256 JWTs, and `API-KEY` header authentication.
  - `drafter/` — Core domain: `scanner.py` (background polling loop + `ThreadPoolExecutor`), `composer.py` (LangChain structured-output pipelines), `services.py` (23h Telegram message cleanup, 14d job-hash cleanup, 6h Upwork token refresh), `upwork_graphql_wrapper/`, `telegram_api_wrapper/`, and `utils/`.
  - `playground/` — Standalone prompt testing and raw LLM context preview endpoints (`/playground/generate`, `/playground/preview/*`).
- `frontend/` — Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Shadcn UI:
  - `lib/backend-client-wrapper.ts` — Typed `fetch` wrapper for all FastAPI endpoints.
  - `lib/backend-auth-context.tsx` — Client JWT session & auto-refresh provider.
  - `app/dashboard/` — Admin Metrics, Live System Logs, My Profiles / Internal Profiles, Profile Create/Edit, User Management, Upwork OAuth & Query Debugger, Prompt Playground, and Settings.

---

## 2. Why There Is No Automated Test Suite

This codebase intentionally ships without an offline unit/integration test suite (`pytest` / Jest / Playwright). Keep these reasons in mind before proposing or scaffolding tests:

1. **Thin integration glue over external APIs:** The core runtime behavior sits across three external systems — **Upwork OAuth2 & GraphQL**, **LLM providers (OpenAI / Google GenAI via LangChain)**, and **Telegram Bot API** — coordinated with Redis distributed locks. Heavily mocked unit tests on thin wrappers mainly assert mock wiring, while real breakages come from live API rate limits, token expiration, non-deterministic LLM responses, or upstream GraphQL schema changes.
2. **No public Upwork sandbox or active CI credentials:** Upwork's GraphQL API requires an approved developer key tied to a live account (unavailable at the December 2026 public release), making automated live contract tests in CI impractical.
3. **Verification was built into runtime product tools instead:**
   - **Live validation on profile save** (`SearchProfilePayload` pings the configured LLM and sends + deletes a real test Telegram message before persisting).
   - **Prompt Playground** (`/dashboard/playground`) to test structured outputs and inspect the exact prompt payload without Upwork keys.
   - **Upwork Query Debugger** (`/dashboard/upwork`) and **real-time WebSocket log viewer** (`/dashboard/logs`).
4. **Educational / solo prototype scope with per-profile blast-radius isolation:** Runtime failures increment a retry counter and auto-disable only the failing profile (`DisabledBy.SYSTEM_ERROR`) after 3 consecutive errors.

### If Adding Tests in the Future
Do **not** write brittle mock-heavy tests around LangChain or Upwork HTTP calls first. Start with targeted `pytest` suites covering pure, deterministic internal logic that requires zero external API keys:
- Auth, JWT validation, and `admin` vs `user` RBAC boundaries (`backend/user/`, `/logs/realtime`).
- Profile creation/enable limits, retry resets, and state transitions (`backend/drafter/utils/profile.py`).
- UTC active-hours window math (`is_profile_in_active_hours` in `backend/drafter/scanner.py`).
- Telegram 4096-character message chunking and split markers (`backend/drafter/telegram_api_wrapper/utils.py`).

---

## 3. Development & Modification Guidelines

- **Authorship & Attribution:** Preserve author attribution (`Musa Chowdhury` — https://github.com/MusaChowdhury) and repository links (`https://github.com/MusaChowdhury/DraftUp`) in docs, package manifests, and UI footers.
- **Secrets Hygiene:** Never commit real `.env` files or API keys. Keep `infrastructure/.env.example`, `backend/.env.example`, and `frontend/.env.example` in sync whenever environment variables change.
- **Formatting & Linting:** Use `ruff` for Python (`backend/`) and `eslint` / `prettier` for TypeScript (`frontend/`).
- **Frontend Env Variables:** `NEXT_PUBLIC_BACKEND_URL` is baked into the Next.js bundle at `npm run build` time (`ARG NEXT_PUBLIC_BACKEND_URL` in `frontend/Dockerfile`), so changing it in Docker requires rebuilding `draft_up_frontend`.
