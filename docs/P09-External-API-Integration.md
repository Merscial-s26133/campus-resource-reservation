# P09 External API Integration

## Scope

The specification allows **only Render and Supabase** and states that no
other paid or third-party service is required (section 3). No third-party
API (maps, email, payments, calendars, AI) was added. The external APIs the
application integrates with are the Supabase services, used through the
official `@supabase/supabase-js` client (2.120).

| Service | Used by | Purpose |
|---|---|---|
| Supabase Auth | web app, API | sign-up, sign-in, sessions, password change; token verification |
| Supabase PostgREST and RPC | API (service role) | all data reads and writes, atomic SQL functions |
| Supabase Storage | API (service role) | resource photos in bucket `resource-images` |
| Supabase Realtime | web app | live notifications |
| Render | hosting only | no API calls from the application |

## Supabase Auth

**Browser** (`apps/web/src/lib/supabaseClient.ts`, `features/auth`):

- `auth.signUp({ email, password, options: { data: { display_name } } })`.
  Email confirmation is off, so a session is returned immediately; the
  database trigger creates the `member` profile from `display_name`.
- `auth.signInWithPassword`, `auth.signOut`, `auth.updateUser({ password })`.
- `auth.onAuthStateChange` keeps the session and refreshes the token; the
  current access token is sent to the API as `Authorization: Bearer`.

**API** (`apps/api/src/middleware/authenticate.ts`):

- `auth.getUser(token)` verifies every token with Supabase (no local JWT
  secret is stored). An invalid or expired token gives `401 UNAUTHENTICATED`.
- The API then loads the profile: role for authorization, status for
  `ACCOUNT_SUSPENDED`.
- Admin operations that touch accounts use the service role client.

## Data access (PostgREST and RPC)

`apps/api/src/repositories/supabase.repository.ts` implements the
`Repository` interface used by the services. Points worth noting:

| Concern | Handling |
|---|---|
| Overlap | Postgres error `23P01` on insert → `409 BOOKING_OVERLAP` |
| Concurrent state changes | `update … where id = ? and status in (…)`; no row updated → `409 INVALID_TRANSITION` |
| Multi-row operations | RPC to `suspend_user`, `create_blackout`, `replace_opening_hours`, `admin_stats` (one transaction each) |
| Public availability | RPC to `public_busy_periods` (start and end only) |
| Unexpected errors | logged server-side, returned as `500 INTERNAL_ERROR` without details |

An in-memory implementation of the same interface is used by the tests, so
the services do not depend on the network to be tested.

## Storage

Upload flow (`POST /resources/:id/images`):

1. `multer` keeps the file in memory with a 5 MB limit (`413` above).
2. The first bytes are checked against JPEG, PNG and WebP signatures
   (`415` otherwise, whatever the file name or MIME header says).
3. At most 3 photos per resource (`409 IMAGE_LIMIT_REACHED`).
4. The file is stored as `<resourceId>/<uuid>.<ext>`; the public URL is
   saved in `resource_images`. Deleting a photo removes the object too.

## Realtime

`apps/web/src/features/notifications/useRealtimeNotifications.ts`
subscribes to `INSERT` events on `public.notifications` filtered by
`recipient_id=eq.<user id>`, after `realtime.setAuth(accessToken)`. RLS on
`notifications` means a user can only receive their own rows even if the
filter were changed. On each event the page refreshes the notification and
booking queries and shows a toast linking to the booking or resource.

## Resilience

| Situation | Behaviour |
|---|---|
| Render API asleep (free plan) | The web app pings `/health` on load; if a request takes more than 2.5 s a "Waking up the server" banner is shown (NFR-07) |
| Network or 5xx error | TanStack Query retries reads up to twice (never on 4xx); pages then show an error state, with a "Try again" button where offered |
| `409` conflicts | Specific messages; the booking form refreshes the slot grid |
| Supabase not configured in the web build | A visible banner instead of a crash |

## Keys and secrets

| Key | Where it lives |
|---|---|
| `anon` key | web build (`VITE_SUPABASE_ANON_KEY`) and API environment; public by design |
| `service_role` key | API environment on Render and GitHub Actions secrets only; never in `apps/web`, never committed |
| Database password | entered by the owner in the Supabase CLI; not stored in the repository |

## Optional integrations not added

| Integration | Status |
|---|---|
| GitHub OAuth sign-in (OD-13) | Not implemented; open decision |
| Email (Resend, SMTP, …) | Out of scope: no sending domain (section 1.4) |
| Calendar sync, iCal | Out of scope (section 13.2) |
