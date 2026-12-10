# P07 Local Setup

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | 22 recommended (≥ 20.12 works) | `node -v` |
| npm | comes with Node | each app has its own `package-lock.json` |
| Git | any recent | |
| Supabase project | free plan | a separate development project is the simplest; the Supabase CLI local stack also works if Docker is installed |
| Supabase CLI | used through `npx supabase@latest` | no global install needed |

## 1. Get the code

```bash
git clone https://github.com/Merscial-s26133/campus-resource-reservation.git
cd campus-resource-reservation
```

## 2. Database

```bash
npx supabase@latest login
npx supabase@latest link --project-ref <your-project-ref>
npx supabase@latest db push --remote --include-seed
```

The CLI asks you to confirm before it changes a hosted project. Without the
CLI, paste `supabase/migrations/0001…0005` in order into the Supabase SQL
editor, then `supabase/seed.sql`.

In the Supabase dashboard, turn **Confirm email** off
(**Authentication → Sign In / Providers → Email**).

## 3. Environment files

`.env.example` lists every variable. Copy the API block to `apps/api/.env`
and the web block to `apps/web/.env`. These files are git-ignored.

```dotenv
# apps/api/.env
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_ANON_KEY=<anon key>
SUPABASE_SERVICE_ROLE_KEY=<service_role key>   # never in apps/web
FRONTEND_ORIGIN=http://localhost:5173
CAMPUS_TIMEZONE=Asia/Tokyo
MAX_ACTIVE_BOOKINGS_PER_USER=5
CHECKIN_GRACE_MINUTES=15
PORT=4000

# apps/web/.env
VITE_API_URL=http://localhost:4000
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
VITE_CAMPUS_TIMEZONE=Asia/Tokyo
```

The API validates its environment at start-up and stops with a clear
message if a variable is missing or invalid (for example an unknown time
zone).

## 4. Run the API

```bash
cd apps/api
npm install
npm run dev          # http://localhost:4000, health at /health
```

## 5. Run the web app

```bash
cd apps/web
npm install
npm run dev          # http://localhost:5173
```

Without Supabase variables the web app still starts and shows a yellow
"Supabase is not configured" banner; this is how the UI was first checked
locally before the project existed.

## 6. Checks before pushing

```bash
# in apps/api and in apps/web
npm run lint
npm run typecheck
npm test
npm run build
```

Expected today: API 173 tests passed, web 5 tests passed, both builds OK.
CI runs the same commands on every push.

## 7. Integration and end-to-end tests (optional locally)

```bash
# apps/api, with SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY set
npm run test:integration

# e2e, with E2E_BASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY set
npm ci
npx playwright install chromium     # or set E2E_CHANNEL=chrome to use an installed Chrome
npx playwright test
```

Both suites create uniquely tagged test accounts and resources and delete
them at the end. The same suites run in GitHub Actions
(**Actions → Integration & E2E → Run workflow**) using repository secrets.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Every API read returns `500 INTERNAL_ERROR` | Migration `0005_grants.sql` not applied (new Supabase projects grant no table privileges by default) |
| Browser shows CORS errors | `FRONTEND_ORIGIN` must equal the web origin exactly, without a trailing slash |
| Web app calls the wrong API | `VITE_*` values are read at build time; restart `npm run dev` or rebuild |
| `db push` targets `127.0.0.1:54322` | Add `--remote` to use the linked project instead of a local stack |
| Sign-up works but no session is returned | Email confirmation is still on in Supabase |
| First request takes a long time | Normal on the Render free plan after inactivity; locally it means the Supabase project is paused |
