# P06 Database and Authentication Setup

## Supabase project

| Item | Value |
|---|---|
| Project name | `campus-resource-reservation` |
| Project ref | `fuxpkbhysrkszagcrybz` |
| Region | Northeast Asia (Tokyo), `ap-northeast-1` |
| Postgres | 17 |
| URL | `https://fuxpkbhysrkszagcrybz.supabase.co` |
| Plan | Free |

## Migrations (`supabase/migrations`)

| File | Content |
|---|---|
| `0001_schema.sql` | Extensions `btree_gist`, `pgcrypto`; enums; 11 tables; indexes; triggers `set_updated_at`, `handle_new_user`, `handle_user_email_change` |
| `0002_rls.sql` | RLS enabled on every table; helper functions `is_admin()`, `is_manager_of(uuid)`, `is_staff()`; policies; column-level grants; `public_busy_periods()`; storage bucket `resource-images`; `notifications` added to the Realtime publication |
| `0003_jobs.sql` | `pg_cron`; `expire_pending()`, `mark_no_shows()`, `complete_bookings()`, `send_reminders()`, `run_booking_jobs()`; job `booking-lifecycle` every minute |
| `0004_api_functions.sql` | Service-role-only atomic functions: `suspend_user`, `create_blackout`, `replace_opening_hours`, `admin_stats` |
| `0005_grants.sql` | Table privileges for `anon`, `authenticated`, `service_role` (needed on new Supabase projects, see P12) |

`supabase/seed.sql` inserts 4 categories, 6 resources (auto and manual) and
their opening hours. It is idempotent.

## Tables

| Table | Purpose |
|---|---|
| `profiles` | One row per auth user: display name, email, role, account status, theme |
| `categories` | Resource categories (unique name) |
| `resources` | Bookable resources and their rules (`approval_mode`, `slot_minutes`, durations, `max_advance_days`, `is_active`) |
| `resource_images` | Up to 3 photos per resource (`position` 0–2) |
| `resource_managers` | Which managers manage which resources |
| `opening_hours` | Weekly windows per resource (`weekday`, `opens_at`, `closes_at`) |
| `blackouts` | Closures with a reason |
| `bookings` | Reservations and their lifecycle |
| `notifications` | In-app notifications (8 types) |
| `audit_log` | Actor, action, target, reason, time |
| `app_settings` | Single row: check-in grace and reminder minutes used by the jobs |

## The no-overlap rule (FR-21)

```sql
constraint bookings_no_overlap exclude using gist (
  resource_id with =,
  tstzrange(start_time, end_time, '[)') with &&
) where (status in ('pending', 'confirmed'))
```

Ranges are half-open, so back-to-back bookings are allowed. Cancelled,
rejected, expired and finished bookings no longer block the slot.

## Row Level Security

| Table | Read | Write from clients |
|---|---|---|
| `profiles` | own row; admins all | own `display_name` only (column grant) |
| `categories` | everyone | admins |
| `opening_hours`, `blackouts`, `resource_images` | everyone | admins, or managers of the resource |
| `resources` | active ones for everyone; all for staff | admins; managers update their own resources |
| `resource_managers` | own assignments; admins all | admins |
| `bookings` | owner, managers of the resource, admins | none (API only) |
| `notifications` | recipient | recipient may set `read_at` only |
| `audit_log` | admins | none (API only) |
| `app_settings` | everyone | none |

Guests see busy periods only through `public_busy_periods(resource, from, to)`,
a `security definer` function that returns start and end times, never the
user or the purpose (FR-30).

The API uses the service role key, which bypasses RLS; RLS protects the
data the browser reads directly (Realtime notifications) and acts as a
second barrier if the API had a bug.

## Scheduled jobs (spec section 10.4)

`booking-lifecycle` runs `run_booking_jobs()` every minute, which calls in
order:

1. `expire_pending()`: `pending` whose start has passed → `expired` (FR-35).
2. `mark_no_shows()`: `confirmed`, not checked in, start + grace passed →
   `no_show` (FR-36).
3. `complete_bookings()`: checked-in bookings whose end has passed →
   `completed` (FR-37).
4. `send_reminders()`: one reminder 30 minutes before a confirmed booking
   (FR-40), recorded in `reminder_sent_at`.

Each function inserts the matching notification and is idempotent.

## Storage

Bucket `resource-images`: public read, 5 MB limit, `image/jpeg`,
`image/png`, `image/webp`. Only the API (service role) uploads and deletes,
after checking the file's magic bytes.

## Authentication

| Setting | Value |
|---|---|
| Provider | Email and password (Supabase Auth) |
| Confirm email | **Off** (spec section 3: no email service) |
| Profile creation | Trigger `handle_new_user` creates a `member` profile, display name from sign-up metadata |
| API verification | `supabase.auth.getUser(token)` on every protected request, then the profile is loaded for role and status |
| Keys | Browser: `anon` key only. API: `anon` and `service_role` keys from the environment |

### First administrator (spec section 9.3)

After registering in the web app, run once in the SQL editor:

```sql
update public.profiles
set role = 'admin'
where id = (select id from auth.users where email = 'you@example.com');
```

The owner's account was promoted this way; further role changes are made in
**Admin → Users**.

## How the setup was applied

All commands were run from the repository root on 2026-12-10.

1. `npx supabase login`: the owner signed in through the browser.
2. `npx supabase link --project-ref fuxpkbhysrkszagcrybz`.
3. `npx supabase db push --remote --dry-run --include-seed` listed
   `0001`–`0004` and `seed.sql`.
4. `npx supabase db push --remote --include-seed`: the owner confirmed the
   change in the terminal.
5. After deployment showed `500` errors on every read, `0005_grants.sql` was
   added and pushed the same way (see P12).
6. The owner turned email confirmation off in **Authentication → Sign In /
   Providers → Email**, and the Site URL set to the Render static site.

## Verification (read-only queries, 2026-12-10)

| Check | Result |
|---|---|
| Migrations recorded remotely | `0001`–`0005` |
| Categories / resources / opening-hour windows | 4 / 6 / 33 |
| Tables in `public` without RLS | 0 |
| `cron.job` | `booking-lifecycle * * * * *` |
| Storage bucket `resource-images` | present |
| `notifications` in `supabase_realtime` | yes |
| Constraint `bookings_no_overlap` | present |
| Profiles after the test runs | 1 (owner, `admin`, `active`); no test users left |
