# P10 Pre-deployment Review

Review done before applying the Render Blueprint on 2026-12-10, then
re-checked on the deployed services.

## Build and tests

| Check | Result |
|---|---|
| API: lint, type-check, 173 tests, build | Passed (CI) |
| Web: lint, type-check, 5 tests, build | Passed (CI) |
| E2E project: type-check | Passed (CI) |
| `npm audit --omit=dev` in `apps/api` and `apps/web` | 0 vulnerabilities (re-run 2026-12-10 while writing this report) |
| Lockfiles committed, `npm ci` used on Render and CI | Yes |

## Security checklist (spec section 9)

| Item | Status | Evidence |
|---|---|---|
| Service role key only in the API | Pass | not referenced in `apps/web`; deployed bundle scanned, only the anon key present |
| No secret in the repository | Pass | `.env` files git-ignored; `render.yaml` uses `sync: false` for keys; `.env.example` has placeholders only |
| Server-side authorization on every write | Pass | middleware chain and service checks; 104 endpoint tests include refusals |
| RLS on every table | Pass | read-only query: 0 public tables without RLS |
| Input validation | Pass | Zod schemas on every body, query and path parameter |
| CORS | Pass | single origin from `FRONTEND_ORIGIN`; other origins refused |
| Security headers | Pass | API: `helmet()`; static site: `X-Frame-Options DENY`, `X-Content-Type-Options nosniff`, `Referrer-Policy strict-origin-when-cross-origin` |
| Rate limits | Pass | 600 requests / 15 min per IP; 30 booking creations and 30 uploads / 10 min; `trust proxy` set to 1 for Render |
| Body size | Pass | JSON limited to 100 kB; uploads to 5 MB |
| File uploads | Pass | magic-byte check, 3 photos maximum, bucket restricted to JPEG/PNG/WebP |
| Error responses | Pass | standard body, no stack traces, `500` details only in server logs |
| Role escalation | Pass | sign-up always `member`; `/me` cannot change the role; admins cannot change their own role |
| Public availability privacy | Pass | `public_busy_periods` returns start and end only; tested twice |

## Configuration review (`render.yaml`)

| Service | Setting | Value |
|---|---|---|
| `campus-reservation-api` (web service) | plan / region | free / singapore |
| | root / build / start | `apps/api` / `npm ci --include=dev && npm run build` / `npm start` |
| | health check | `/health` |
| | environment | `NODE_VERSION 22`, `NODE_ENV production`, `CAMPUS_TIMEZONE Asia/Tokyo`, limits; Supabase keys and `FRONTEND_ORIGIN` entered by the owner |
| `campus-reservation-web` (static site) | root / build / publish | `apps/web` / `npm ci --include=dev && npm run build` / `dist` |
| | routing | rewrite `/*` → `/index.html` (client-side routes) |
| | caching | `/assets/*` immutable for one year |
| | environment | `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_CAMPUS_TIMEZONE` |

Singapore is the closest Render region to the Supabase project in Tokyo.

## Database review

| Item | Status |
|---|---|
| Migrations apply cleanly in order (`db push --dry-run`) | Pass |
| Seed is idempotent | Pass |
| `pg_cron` job scheduled once (unschedule before schedule) | Pass |
| Email confirmation disabled | Done by the owner in the dashboard |
| Table privileges for API roles | **Missed**: found after deployment and fixed by `0005_grants.sql` (P12) |

## Free-tier risks accepted

| Risk | Mitigation |
|---|---|
| Render web service sleeps after 15 minutes idle; first request takes about a minute | "Waking up the server" banner; health ping on page load |
| Supabase free project pauses after a week without activity | The owner restores it from the dashboard; documented in the README |
| Limited database size and bandwidth | Photos limited to 3 × 5 MB per resource |

## Decision

Go for deployment. One issue (missing table grants) was not caught by this
review because the endpoint tests use the in-memory repository and the
integration suite had not yet been run against the new project; it was
found in the first smoke test and fixed the same day.
