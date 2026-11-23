# SabiBudget

**Know your money. Control your money. Grow your money.**

Nigeria-first personal finance, budgeting and expense-tracking app. All amounts are Naira (₦).

## Project architecture

The project separates the product frontend and Python backend. The current frontend framework migration is isolated on `nextjs-frontend-migration`: 

- `frontend/` — React 19, Next.js App Router, TypeScript and Privy Google sign-in. The existing app component and stylesheet are retained without a visual redesign.
- `backend/` — Python 3.12+, FastAPI, SQLAlchemy 2.x, Pydantic v2, PostgreSQL and Alembic.
- `docker-compose.yml` — PostgreSQL and FastAPI backend for local development.
- `.env.example` — configuration names only; no credentials are committed.

The Next.js migration is being reviewed on a separate branch from `main`. The existing AppDeploy production app (`pocketbudget-b0pulv`, `sabibudget.app`) has not been deployed over, deleted or modified by this work. Do not point live traffic at this branch until all migration and QA gates are passed.

## Backend capabilities

- Email/password account registration and verification.
- Argon2 password hashing, short-lived JWT access tokens and rotating refresh sessions stored in HttpOnly cookies.
- Forgot-password and reset-password token flows, plus SMTP email adapter.
- Authenticated profile endpoints.
- Per-user default categories and custom categories.
- Transaction CRUD, text/date/type/category/amount filtering and pagination.
- Decimal-safe amounts stored as PostgreSQL `NUMERIC(14,2)`.
- Global and category budgets with actual spending, remaining amount, usage percentage and warning thresholds.
- Savings goals with a separate contribution ledger; goal contributions do not become income.
- Bill CRUD, mark-paid, and one-time / weekly / monthly / yearly frequency.
- Actual-record analytics for overview, spending, income, category breakdown and trends.
- Private receipt upload with image validation, size limits and OCR adapter. A receipt becomes a transaction only after explicit confirmation.
- Deterministic, database-derived insight generation when no AI provider is configured.
- Legacy AppDeploy data export/import bridge; import requires the verified new account email to match the source account email and is limited to a single import per account.
- Backwards-compatibility endpoints for the unchanged UI’s user-owned cloud snapshot.

## Frontend status

The existing React screen and CSS remain in `frontend/src/`, now served through the Next.js App Router. The 3D wallet sign-in hero, dashboard layout, colour palette, spacing and existing styling are retained. Email/password sign-in remains available, with Google social sign-in powered by Privy. The browser-storage-dependent screen is loaded client-side to avoid server-side access to `window` or `localStorage`. The API adapter uses a same-origin or configured `NEXT_PUBLIC_API_BASE_URL`.

The UI still uses its former consolidated personal-data shape through authenticated compatibility endpoints while the normalized REST API is available for transactions, budgets, goals, bills and analytics. This allows the product data view to keep its current structure during a staged cutover; moving every screen to normalized endpoints remains a next integration step.

The Team workspace existed in the original interface and original backend, but complex Team workspace features are excluded from the new personal-finance MVP scope. No Team data is discarded from the old AppDeploy account, and the migration exporter does not transfer team workspaces in this first cutover.

## Local development

1. Copy `.env.example` to `.env`.
2. Set a unique `POSTGRES_PASSWORD`, a cryptographically random `SECRET_KEY` (at least 64 characters), exact `CORS_ORIGINS`, `FRONTEND_BASE_URL`, and SMTP values.
3. Start the database and API:

```bash
docker compose up --build
```

4. Open `http://localhost:8000/docs` for Swagger/OpenAPI.
5. Open `http://localhost:8000/api/_healthcheck` for health status.

The API container runs Alembic migrations before starting Uvicorn.

Frontend dependencies:

```bash
cd frontend
npm install
npm run dev
```

Set `NEXT_PUBLIC_API_BASE_URL` in `frontend/.env.local` or the frontend deployment environment to the API origin when the frontend and API are hosted on separate origins. The API must allow that exact origin in `CORS_ORIGINS`. For production, HTTPS is required because the refresh session cookie is Secure and cross-site. The Next.js frontend runs at `http://localhost:3000` by default.

### Privy Google sign-in setup

1. Create a Privy app in the [Privy Dashboard](https://dashboard.privy.io/).
2. Under **Authentication / Login methods**, enable **Google**.
3. Under **User management → Authentication → Advanced**, enable **Return user data in an identity token**. SabiBudget verifies both the access token and identity token on the FastAPI server.
4. Add the web origins `http://localhost:3000` and your production HTTPS frontend domain to the allowed origins for the Privy app/client.
5. Copy the Privy **App ID** and its public **Access token verification key** from the Privy app settings. The verification key is public key material; do not use an App Secret, wallet key, or user token in its place.
6. Set `NEXT_PUBLIC_PRIVY_APP_ID` in `frontend/.env.local`. Set `PRIVY_APP_ID` and `PRIVY_VERIFICATION_KEY` in the backend environment. `PRIVY_VERIFICATION_KEY` accepts the PEM public key with literal `\\n` line breaks.
7. Rebuild/restart both services so the public frontend App ID and server-side verification key are loaded.

The frontend obtains Privy access and identity tokens from the SDK and posts them to `POST /api/v1/auth/privy`. FastAPI verifies both ES256 signatures, app audience and `privy.io` issuer, checks that the tokens refer to the same Privy DID, and reads the email/name from the verified Google-linked account. It then creates or looks up the SabiBudget account and issues SabiBudget's own short-lived access token plus HttpOnly refresh cookie. The Privy App ID is public; the verification key belongs only in the backend environment.

Existing email/password accounts are not automatically merged with a Google account by matching email. This avoids taking over an existing account based solely on an email string. Existing users should continue signing in with their current method until an authenticated account-linking flow is added.


## Admin analytics dashboard

The restricted analytics workspace is available at `/admin/analytics` after the Next.js frontend and FastAPI backend are deployed together.

1. Set `ADMIN_EMAILS` in the **backend** environment to the verified SabiBudget account email you want to authorize. Multiple addresses can be comma-separated. Keep this setting private and only include trusted administrators.
2. Apply the database migration with `alembic upgrade head` (or `docker compose exec api alembic upgrade head` in the supplied Compose environment).
3. Deploy/restart the FastAPI backend and Next.js frontend so telemetry and the dashboard route are both active.
4. Sign in using an allow-listed account and visit `/admin/analytics`.

The dashboard reports account totals and signups, active users, successful/failed sign-ins, UI section views, API activity, feature usage, transaction/budget/goal/bill/receipt record counts, request errors, response times and a recent activity feed. It does not display transaction amounts, merchant names, descriptions, receipt contents, request bodies, query-string values, IP addresses or browser fingerprints. Endpoint routes are stored as route templates (for example, `/api/v1/transactions/{transaction_id}`) rather than individual record URLs.

Existing user totals and signup dates can be read from existing database records. Active-user, feature-usage and event-feed coverage starts only after the activity migration and telemetry-enabled backend are running; older app visits cannot be reconstructed from these new events. Payment/subscription metrics are intentionally absent because payment processing is not enabled in the current backend.

The frontend sends a single allow-listed `ui.tab_view` event when a signed-in customer changes app sections. The backend also logs API/legacy compatibility requests and authentication outcomes. Analytics writes are isolated from customer actions: a telemetry failure must not make a product request fail.

## Database migrations

```bash
docker compose exec api alembic upgrade head
docker compose exec api alembic current
```

Create a future migration:

```bash
docker compose exec api alembic revision --autogenerate -m "describe schema change"
docker compose exec api alembic upgrade head
```

## Tests

From `backend/`:

```bash
pip install -r requirements.txt
pytest -q
```

The initial tests check authenticated access, user-to-user transaction isolation and that savings contributions do not inflate income records. Add endpoint and migration tests before production.

## Legacy data migration procedure

1. The account holder signs into the current SabiBudget production app.
2. From the existing migration/export control, download the authenticated `sabibudget-migration` JSON file.
3. Create a new SabiBudget account using the same email address and complete email verification.
4. Sign into the new frontend and submit the downloaded export to `POST /api/v1/migrations/import-legacy` as JSON: `{ "payload": <export-file-content> }`.
5. Review the imported transactions, goals, bills and budgets. Compare record counts and totals against the source export before using the new account as the primary record.
6. Retain an independent copy of the export. The source AppDeploy records remain untouched.

The import does not transfer passwords, login sessions or bank credentials. It does not accept a source user ID as proof of identity. Email matching is performed against the verified account in the new database. The current source export can include team workspaces; the MVP importer only brings across personal finance records.

## Security and production hardening

- Keep `.env`, database credentials, JWT signing secrets and SMTP credentials out of Git.
- Use HTTPS and exact CORS origins.
- Keep PostgreSQL and `private_uploads/` inaccessible from the public web.
- Configure encrypted database and receipt backups and test restoration.
- Configure SMTP before production account verification/password reset.
- Add shared rate limiting for login, refresh, password reset and file upload at an API gateway or Redis-backed service before public release.
- Configure log retention, monitoring, incident response, account deletion/anonymisation and receipt retention policies.
- Confirm the selected hosting provider offers persistent private file storage.
- Do not claim that any application is hacker-proof.

## Known gaps before production

- The existing data compatibility layer persists the current frontend snapshot; not all existing frontend screens have yet been refactored to call the normalized endpoints directly.
- Automated CI and full integration/visual regression QA must pass before release.
- Production SMTP and production secrets are not supplied in source control.
- Rate limiting, transactional email delivery, backup/restore drill and account retention workflows need production configuration.
- OCR is best-effort; scanned values need user review and confirmation.
- No generative AI provider is configured. Insights use deterministic calculations so no fabricated AI output is shown.
- The FastAPI service must be deployed to a Python-capable host. The existing AppDeploy backend runtime is Node/TypeScript, so this FastAPI backend cannot be deployed as its backend there.

## Non-goals for this MVP

Direct bank linking, Mono/open banking, automatic bank transaction sync, crypto, lending, credit scoring, investment advice, complex Team workspaces, native mobile apps and multi-currency support remain out of scope.
