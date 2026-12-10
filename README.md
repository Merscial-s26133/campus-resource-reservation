# Campus Resource Reservation Platform

Members of a campus book shared resources (study rooms, lab equipment, sports
courts, projectors) in time slots. Managers approve requests and maintain their
resources; administrators manage users, categories and statistics. The full
requirements are in [`s26133_specifications.md`](s26133_specifications.md).

| Layer          | Technology                                                     | Hosting                |
| -------------- | -------------------------------------------------------------- | ---------------------- |
| Web app        | React 18, Vite, TypeScript, Tailwind CSS, TanStack Query       | Render Static Site     |
| API            | Node.js, Express 5, TypeScript, Zod                            | Render Web Service     |
| Database       | PostgreSQL (exclusion constraint, RLS, `pg_cron`)              | Supabase               |
| Auth, files    | Supabase Auth (email + password), Supabase Storage             | Supabase               |
| Live updates   | Supabase Realtime on `notifications`                           | Supabase               |

Everything runs on free tiers. No email service and no custom domain are used.

## Project documents

| Phase | Document |
| ----- | -------- |
| P02 | [Sample application idea](docs/P02-Sample-Application-Idea.md) |
| P03 | [Review and simplification](docs/P03-Review-and-Simplify.md) |
| P04 | [Implementation plan](docs/P04-Implementation-Planning.md) |
| P05 | [Core implementation](docs/P05-Core-Implementation.md) |
| P06 | [Database and authentication setup](docs/P06-Database-and-Auth-Setup.md) |
| P07 | [Local setup](docs/P07-Local-Setup.md) |
| P08 | [Functional testing](docs/P08-Functional-Testing.md) |
| P09 | [External API integration](docs/P09-External-API-Integration.md) |
| P10 | [Pre-deployment review](docs/P10-Pre-deployment-Review.md) |
| P11 | [Deployment support](docs/P11-Deployment-Support.md) |
| P12 | [Debugging](docs/P12-Debugging.md) |
| P13 | [Specification verification](docs/P13-Specification-Verification.md) |
| P14 | [Documentation and user guide](docs/P14-Documentation.md) |

## How it works

- **No double booking, ever.** `bookings` has a PostgreSQL exclusion constraint
  on `(resource_id, tstzrange(start_time, end_time))` for `pending` and
  `confirmed` rows. The API simply inserts; a violation (`23P01`) becomes
  `409 BOOKING_OVERLAP`. Ten parallel requests for one slot give one `201` and
  nine `409` (tested).
- **Business rules in the API** (`apps/api/src/domain`): opening hours in the
  campus time zone (DST-safe), slot grid, min/max duration, booking horizon,
  capacity, blackouts, active-booking limit, state machine.
- **Scheduled work in the database**: a `pg_cron` job runs every minute and
  expires stale `pending` requests, marks no-shows, completes past bookings and
  sends 30-minute reminders (`supabase/migrations/0003_jobs.sql`).
- **Row Level Security on every table**; the browser only reads its own data
  directly (notifications via Realtime). The service role key lives only in
  the API.
- **Live notifications**: rows inserted in `notifications` are pushed to the
  recipient's open pages with Supabase Realtime.

## Repository layout

```text
.
├── render.yaml                   Render Blueprint (API + static site)
├── .env.example                  every environment variable, without values
├── .github/workflows/            ci.yml (every push) and integration.yml (manual)
├── supabase/
│   ├── config.toml
│   ├── seed.sql                  sample categories, resources, opening hours
│   └── migrations/               0001 schema, 0002 RLS, 0003 jobs, 0004 API functions, 0005 grants
├── apps/
│   ├── api/                      Express API (src/domain, routes, services, tests)
│   └── web/                      React app (src/features, components, lib)
└── e2e/                          Playwright end-to-end tests
```

## Local development

Requirements: Node.js 22 (any version ≥ 20.12 works; Node 20 reached end of
life in April 2026, so the Render services pin Node 22), npm, and a Supabase
project (a dedicated development project is the simplest; the Supabase CLI
local stack also works if Docker is installed).

```bash
# 1. Database: link the project and apply the migrations and the seed
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
psql "<connection string>" -f supabase/seed.sql   # or paste it in the SQL editor

# 2. API
cd apps/api
cp ../../.env.example .env      # keep the API block, fill in the Supabase values
npm install
npm run dev                     # http://localhost:4000, health check at /health

# 3. Web app (another terminal)
cd apps/web
cp ../../.env.example .env      # keep the web block
npm install
npm run dev                     # http://localhost:5173
```

## Deployment (Render + Supabase)

### 1. Supabase

1. Create a project (choose the Tokyo region to match `CAMPUS_TIMEZONE`).
2. **Authentication → Sign In / Providers → Email**: keep Email enabled and turn
   **Confirm email off**.
3. Apply the migrations, either with `npx supabase db push` (above) or by
   pasting `supabase/migrations/0001…0005` in order into the **SQL editor**.
   They enable `btree_gist` and `pg_cron`, create the `resource-images` storage
   bucket with its policies and add `notifications` to the Realtime publication.
4. Run `supabase/seed.sql` in the SQL editor for sample data.
5. Note the **Project URL**, the **anon / publishable key** and the
   **service_role / secret key** (Project Settings → API Keys).

### 2. Render

1. **New → Blueprint**, select this repository. Render reads `render.yaml` and
   creates `campus-reservation-api` (web service, `/health` check) and
   `campus-reservation-web` (static site with the `/* → /index.html` rewrite).
2. Fill in the values Render asks for:

   | Service | Variable                    | Value                                            |
   | ------- | --------------------------- | ------------------------------------------------ |
   | API     | `SUPABASE_URL`              | Project URL                                      |
   | API     | `SUPABASE_ANON_KEY`         | anon / publishable key                           |
   | API     | `SUPABASE_SERVICE_ROLE_KEY` | service_role / secret key (**API only**)         |
   | API     | `FRONTEND_ORIGIN`           | URL of the static site, no trailing slash        |
   | Web     | `VITE_API_URL`              | URL of the API service                           |
   | Web     | `VITE_SUPABASE_URL`         | Project URL                                      |
   | Web     | `VITE_SUPABASE_ANON_KEY`    | anon / publishable key                           |

   The service URLs are known once the services exist; set them, then trigger
   a manual deploy of the static site (`VITE_*` values are read at build time).
3. In Supabase, **Authentication → URL Configuration**: set the Site URL to the
   static site URL.

### 3. First administrator

Register an account in the web app, then run in the Supabase SQL editor:

```sql
update public.profiles
set role = 'admin'
where id = (select id from auth.users where email = 'you@example.com');
```

Sign out and in again. Further role changes are made in **Admin → Users**.

### Free-tier behaviour

- **Render cold start**: the free API sleeps after 15 minutes without traffic.
  The next request can take up to about a minute. The web app pings `/health`
  on load and shows a "Waking up the server…" banner while requests are slow.
- **Supabase pause**: a free project is paused after about a week without
  activity. Restore it from the Supabase dashboard (data is kept); the
  `pg_cron` job resumes with it.
- Scheduled work uses `pg_cron` in Supabase, not Render Cron Jobs (not free).

## Tests

| Suite                | Command (in the folder)          | What it covers                                                           |
| -------------------- | -------------------------------- | ------------------------------------------------------------------------ |
| API unit + endpoints | `apps/api`: `npm test`           | domain rules, DST, state machine, permissions; every endpoint (Supertest) |
| Web unit             | `apps/web`: `npm test`           | slot grid and live validation, time-zone helpers                         |
| API integration      | `apps/api`: `npm run test:integration` | real Supabase: concurrency (10 parallel → 1 × 201), RLS, jobs, Realtime rows |
| End-to-end           | `e2e`: `npx playwright test`     | the five journeys of spec section 11.3                                   |

GitHub Actions runs lint, type-check, unit tests and builds on every push
(`ci.yml`).

### Running the integration and E2E tests

Both create their own uniquely tagged accounts and resources through the
Supabase admin API and delete them afterwards. They need, as environment
variables (or as repository secrets for the manual **Integration & E2E**
workflow):

```
SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY   # integration
E2E_BASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY        # end-to-end
```

Locally: `cd e2e && npm ci && npx playwright install chromium && npx playwright test`
(or set `E2E_CHANNEL=chrome` to use an installed Chrome).

## API overview

Base path `/api/v1`, JSON, `Authorization: Bearer <Supabase access token>`.
Errors always have the shape `{ "error": { "code", "message", "details" } }`.

| Area          | Endpoints                                                                                          |
| ------------- | -------------------------------------------------------------------------------------------------- |
| Profile       | `GET/PATCH /me`                                                                                    |
| Catalogue     | `GET /categories`, `GET /resources`, `GET /resources/:id`, `GET /resources/:id/availability`        |
| Bookings      | `POST/GET /bookings`, `GET/PATCH /bookings/:id`, `POST /bookings/:id/{cancel,check-in,approve,reject}` |
| Manager       | `GET /manager/bookings`, resource `PATCH`, `/deactivate`, `/images`, `/opening-hours`, `/blackouts` |
| Notifications | `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all`                |
| Admin         | `/admin/users` (role, suspend, reactivate), `/admin/stats`, `/admin/audit-log`, categories, managers |

## Deviations from the specification

- **Node.js 22** instead of 20 on Render: Node 20 is end-of-life; the code
  supports ≥ 20.12.
- **Extra error codes** beyond section 10.2 for cases it does not name:
  `BLACKOUT_CONFLICT` (blackout overlaps bookings; retry with `?confirm=true`),
  `CATEGORY_EXISTS`, `IMAGE_LIMIT_REACHED`, `PAYLOAD_TOO_LARGE`,
  `UNSUPPORTED_MEDIA_TYPE`, `RATE_LIMITED`, `INTERNAL_ERROR`.
- **`0004_api_functions.sql`**: small `security definer` functions callable
  only by the service role, so multi-row operations (suspension, blackout with
  cancellations, opening-hours replacement) are atomic.
