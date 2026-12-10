# P11 Deployment Support

## Deployed system

| Part | URL | Host |
|---|---|---|
| Web app | https://campus-reservation-web.onrender.com | Render static site (free) |
| API | https://campus-reservation-api.onrender.com (`/health`) | Render web service (free, Singapore) |
| Database, Auth, Storage, Realtime | https://fuxpkbhysrkszagcrybz.supabase.co | Supabase (free, Tokyo) |
| Source | https://github.com/Merscial-s26133/campus-resource-reservation | GitHub, public |

No custom domain is used (spec section 3).

## Steps as performed on 2026-12-10

Responsibilities: the AI assistant prepared the code, commands and
checks; the owner performed every sign-in, consent and secret entry.

| # | Step | Who | Notes |
|---|---|---|---|
| 1 | Create the public repository and push `main` | Assistant (owner's `gh` session) | The first push was rejected because the token lacked the `workflow` scope; the owner ran `gh auth refresh -h github.com -s workflow` |
| 2 | Create the Supabase project (Tokyo) | Owner | Dashboard |
| 3 | `supabase login`, `link`, `db push --remote --include-seed` | Owner's terminal | CLI asks for confirmation before changing the hosted database |
| 4 | Turn off **Confirm email** | Owner | Authentication settings |
| 5 | Apply the Blueprint (`render.yaml`) | Owner | Render dashboard → New → Blueprint; values for `sync: false` variables entered there |
| 6 | Smoke tests | Assistant | Every read returned `500`: missing table grants; `0005_grants.sql` written and pushed by the owner (P12) |
| 7 | Set Supabase **Site URL** to the web URL | Owner | Authentication → URL Configuration |
| 8 | Register in the web app and promote to admin | Owner | SQL statement in P06 |
| 9 | Add GitHub Actions secrets | Owner | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `E2E_BASE_URL` |
| 10 | Run **Integration & E2E** | Assistant | First run found the blank-page bug (P12); after the fix: 7/7 and 5/5 |
| 11 | Clean-up check | Assistant | Read-only queries: no test users, bookings or resources left |

## Environment variables

### API (`campus-reservation-api`)

| Variable | Value / source |
|---|---|
| `NODE_VERSION` | `22` |
| `NODE_ENV` | `production` |
| `SUPABASE_URL` | entered in Render |
| `SUPABASE_ANON_KEY` | entered in Render |
| `SUPABASE_SERVICE_ROLE_KEY` | entered in Render (secret) |
| `FRONTEND_ORIGIN` | `https://campus-reservation-web.onrender.com` |
| `CAMPUS_TIMEZONE` | `Asia/Tokyo` |
| `MAX_ACTIVE_BOOKINGS_PER_USER` | `5` |
| `CHECKIN_GRACE_MINUTES` | `15` |

### Web (`campus-reservation-web`, read at build time)

| Variable | Value |
|---|---|
| `VITE_API_URL` | `https://campus-reservation-api.onrender.com` |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | anon key |
| `VITE_CAMPUS_TIMEZONE` | `Asia/Tokyo` |

Changing a `VITE_*` variable needs a new deploy of the static site.

## Post-deployment verification

| Check | Result |
|---|---|
| `GET /health` | `200` |
| `GET /api/v1/categories`, `/resources` | 4 categories, 6 resources |
| Resource detail and availability | opening hours shown in Tokyo time |
| Protected route without token | `401` |
| CORS | only the web origin allowed |
| Deep link reload (for example `/resources/<id>`) | served by the rewrite rule |
| Web bundle | anon key only |
| Integration suite on production | 7/7 passed (run 48487113170) |
| Playwright journeys on the deployed site | 5/5 passed (run 48487113170) |

## Operating the deployment

| Task | How |
|---|---|
| Deploy a change | Push to `main`; Render auto-deploys both services; CI runs on the same push |
| Apply a new migration | Add `supabase/migrations/000N_*.sql`, then `npx supabase@latest db push --remote` |
| Check the lifecycle job | SQL: `select * from cron.job_run_details order by start_time desc limit 5;` |
| Roll back the code | Render → service → Events → redeploy a previous commit |
| Rotate the service role key | Supabase → API keys; update Render and the GitHub secret |
| Re-run the end-to-end checks | GitHub → Actions → Integration & E2E → Run workflow |
| Project paused by Supabase | Restore it from the Supabase dashboard |

## Known limits of the free plans

- The API sleeps after 15 minutes without traffic; the first request then
  takes about a minute and the web app shows a "Waking up the server"
  banner.
- The `pg_cron` job keeps running while the API sleeps, so bookings still
  expire and complete on time.
- Supabase pauses projects after a week without activity.
