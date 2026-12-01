# DraftUp

Refreshing Upwork feeds all day and rewriting variations of the same cover letter gets old fast. **DraftUp** sits in the background watching your Upwork search queries, filters out low-signal job posts, drafts tailored cover letters and screening answers using your own LLM prompts, and drops the result into Telegram so you can read it over, edit it, and decide whether the job is worth applying to.

It **never auto-bids or submits proposals** on Upwork — a human always reviews and applies manually.

---

## How It Looks in Practice

*(Dashboard views below are rendered from the UI with sample data; the Telegram capture is from an actual test run.)*

### 1. Connect Upwork & Debug Queries
Connect your Upwork developer credentials via OAuth2 (automatic callback or manual code fallback) and verify search queries directly against the GraphQL API.

![Upwork Integration & Job Query Debugger](docs/1-upwork-auth.jpg)

### 2. Configure a Search Profile
Each profile defines its own search query, LLM model/API key, Telegram target, optional validation & refinement prompts, minimum client thresholds, and UTC active hours.

![Search Profile Configuration](docs/2-search-profile.jpg)

### 3. Review Drafts in Telegram
Matching jobs arrive in Telegram formatted with a summary, skills, drafted cover letter, screening answers, and job link — then auto-delete from the chat after 23 hours.

<p align="center">
  <img src="docs/3-telegram-output.jpg" width="320" alt="DraftUp Telegram Bot Output" />
</p>

---

## Pipeline at a Glance

```text
  Upwork GraphQL Feed (sorted by recency)
          │
          ▼
  Static Client Gate ──► Skips low spend / hire rate / review score & seen SHA-256 job hashes
          │
          ▼
  Optional LLM Gate  ──► Custom validation prompt checks if the post actually fits what you do
          │
          ▼
  Two-Pass Drafter   ──► Summary + Cover Letter (+ optional refine pass) + Screening Answers
          │
          ▼
  Telegram Delivery  ──► Chunked message with job link (auto-deleted from chat after 23h)
```

---

## Design Decisions & Data Minimization

Rather than gluing a cron script to an LLM call, a few deliberate choices shaped how DraftUp handles Upwork data and API quotas:

- **Zero job-content storage (hash-only dedup):** Upwork job titles, descriptions, URLs, and client info are never stored in Postgres. Seen jobs are recorded only as irreversible `SHA-256(job_id:profile_id)` hashes that expire after 14 days, and GraphQL query responses live in Redis for just 30 seconds.
- **23-hour automatic Telegram cleanup:** Sent Telegram messages are tracked by `message_id` only and deleted automatically after 23 hours to stay within 24-hour retention expectations.
- **Read-only official API & quota caps:** Uses Upwork's official OAuth2 + read-only GraphQL search endpoints (no scraping, no proposal-submission mutations). Searches pass through Redis distributed locks, priority buckets (`high` for background scans, `low` for manual queries, capped well under Upwork's daily quota), and fixed per-request delays.
- **Two-pass prompts + standalone Playground:** Each profile supports an initial draft prompt *plus* an optional refinement pass for both cover letters and screening questions. The **Playground** (`/dashboard/playground`) lets you iterate on prompts and inspect the exact raw context sent to the LLM — even without an Upwork API key.
- **Quiet hours & per-profile circuit breaking:** Profiles support UTC active-hour windows so you aren't burning LLM tokens overnight. If a profile errors 3 times in a row, only that profile disables itself (`SYSTEM_ERROR`) without affecting other users.
- **Verify-on-save credentials & live logs:** Saving or enabling a profile runs a live LLM ping and sends + deletes a test Telegram message. Admins get 7-day quota/scanner metrics (`/dashboard`), multi-user RBAC (`admin` / `user` + API keys), and real-time WebSocket server logs (`/dashboard/logs`).

---

## Running It (Debian / Ubuntu)

Requires Docker and Docker Compose. Run the launcher from the repo root:

```bash
./draftup.sh
```

It creates missing `.env` files on first run and lets you pick a mode:

- `./draftup.sh deploy` — Full stack in Docker (enable WebSockets on your reverse proxy for `/logs/realtime`).
- `./draftup.sh infra` — PostgreSQL + Redis only, for local backend/frontend dev.
- `./draftup.sh stop` / `./draftup.sh reset` — Stop containers, or wipe saved data.

---

> [!NOTE]
> - Built as an educational reference project to explore OAuth2 + GraphQL polling, Redis rate limiting, multi-pass LLM prompts, and live WebSocket log streaming — not for unattended bots or proposal spam.
> - Most of the codebase was generated with AI.
> - Last tested against live integrations around January 2026.
