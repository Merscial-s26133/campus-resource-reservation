# P04 Implementation Plan

## Approval

The owner approved the specification and asked to start implementation
("the specifications, let's start"), then confirmed the GitHub account
(`Merscial-s26133`), the repository name and visibility
(`campus-resource-reservation`, public) and the campus time zone
(`Asia/Tokyo`). This plan was followed as written; changes found during the
work are recorded in P12.

## Architecture

```text
Browser (React SPA, Render Static Site)
  │  Supabase Auth (sign up / sign in)  ──────────────►  Supabase Auth
  │  Realtime subscription (own notifications) ───────►  Supabase Realtime
  │  REST + Bearer JWT
  ▼
Express API (Render Web Service)
  │  verifies the JWT (auth.getUser), loads the profile and role
  │  domain rules → services → repository
  ▼
Supabase (service role): PostgreSQL + RLS + exclusion constraint
                         pg_cron lifecycle job, Storage bucket, Realtime
```

- **Business rules in pure functions** (`apps/api/src/domain`) so they are
  unit-tested without a database.
- **Dependency injection**: `createApp(deps)` receives config, repository,
  auth gateway, storage gateway, clock and logger. Tests inject an in-memory
  repository and a fake clock; production injects Supabase.
- **Database as the last line of defence**: exclusion constraint, foreign
  keys, check constraints and RLS hold even if the API has a bug.

## Repository layout (spec section 18.2)

```text
render.yaml · README.md · .env.example
.github/  copilot-instructions.md, workflows/ci.yml, workflows/integration.yml
supabase/ config.toml, seed.sql, migrations/0001…0005
apps/api/ src/{config,domain,lib,middleware,repositories,routes,services,tests}
apps/web/ src/{components,features,lib}
e2e/      Playwright journeys
docs/     P02–P14 project documents
```

## Technology choices

| Layer | Choice | Version |
|---|---|---|
| API | Express, TypeScript (ESM, NodeNext), Zod | 5.3, 6.0, 4.6 |
| API security | helmet, express-rate-limit, cors, multer | 9, 8, 2.8, 2 |
| Time | date-fns, date-fns-tz | 4, 3 |
| Web | React, React Router, TanStack Query | 18.3, 7.18, 5 |
| Forms | react-hook-form + Zod resolver | 7.93 |
| Styling | Tailwind CSS (Vite plugin), self-hosted fonts | 4.3 |
| Build | Vite | 8.4 |
| Tests | Vitest, Supertest, Playwright | 5, 7, 1.65 |
| Data | supabase-js | 2.120 |

React Router 7 is used because React Router 8 requires React 19, while the
specification fixes React 18.

## Build order (spec section 18.4) and status

| # | Step | Status |
|---|---|---|
| 1 | Repository, tooling, CI, `.env.example` | Done |
| 2 | Migrations and seed data | Done |
| 3 | API skeleton: config, error handler, `/health`, auth middleware, `/me` | Done |
| 4 | Domain functions with unit tests | Done |
| 5 | Catalogue and resource management endpoints | Done |
| 6 | Booking endpoints, including the concurrency test | Done |
| 7 | Approval, check-in, notifications, scheduled job functions | Done |
| 8 | Admin endpoints | Done |
| 9 | Frontend: layout, auth, catalogue, resource page, booking form, My bookings | Done |
| 10 | Frontend: Realtime notifications, manager pages, admin pages | Done |
| 11 | E2E tests, accessibility pass, `render.yaml`, README, deployment | Done, except a formal accessibility audit: labels, alt text and native dialogs were built in, but no audit tool or screen reader was used (P13) |

## Testing plan

| Level | Tool | Scope | Where it runs |
|---|---|---|---|
| Unit | Vitest | booking rules, availability and DST, transitions, permissions | CI, every push |
| Endpoint | Vitest + Supertest | every endpoint against the in-memory repository | CI, every push |
| Web unit | Vitest | slot grid, live validation, time-zone helpers | CI, every push |
| Integration | Vitest | real Supabase: trigger, concurrency, RLS, privacy, jobs, suspension | Manual workflow |
| End-to-end | Playwright | the five journeys of section 11.3 on the deployed site | Manual workflow |

## Deployment plan (spec section 12.3)

1. Create the GitHub repository and push.
2. Create the Supabase project (Tokyo region), disable email confirmation.
3. Apply migrations and seed with the Supabase CLI (`db push`).
4. Apply the `render.yaml` Blueprint; enter secrets in Render only.
5. Smoke-test the deployed URLs, promote the first administrator.
6. Run the integration and E2E suites against production.

## Responsibilities

| Task | Who |
|---|---|
| Code, tests, documentation, commits | Claude (AI assistant) |
| Sign-ins, OAuth consents, permission grants | Project owner |
| Secrets (Supabase keys, DB password) entered in Render and GitHub | Project owner |
| Confirmations of changes to the production database | Project owner |
