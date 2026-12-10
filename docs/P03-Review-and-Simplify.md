# P03 Review and Simplification

## Assessment

The specification (`s26133_specifications.md`, version 0.1) is precise on
the parts that matter most: the no-overlap rule is normative SQL, the booking
state machine is a table, every requirement has an ID, and the API, error
codes, RLS rules, environment variables and build order are all listed.
It is implementable as written. The review below lists what was unclear,
how each point was resolved, and what was simplified or deferred.

## Decisions confirmed with the project owner

| Topic | Decision |
|---|---|
| GitHub account | `Merscial-s26133` |
| Repository | `campus-resource-reservation`, public |
| `CAMPUS_TIMEZONE` | `Asia/Tokyo` |
| Hosting | Render (static site + web service) and Supabase only, free plans |

## Unclear or missing items, and how they were resolved

| # | Item | Resolution |
|---|---|---|
| R1 | FR-17 says a blackout over existing bookings "requires confirmation", but no error code or API shape is given | First call returns `409 BLACKOUT_CONFLICT` listing the affected bookings; the client repeats with `?confirm=true`, which cancels and notifies them atomically |
| R2 | Section 10.2 lists error codes for bookings only | Added `BLACKOUT_CONFLICT`, `CATEGORY_EXISTS`, `IMAGE_LIMIT_REACHED`, `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`, `RATE_LIMITED`, `INTERNAL_ERROR` with the same error body |
| R3 | Opening hours "per weekday" do not say how a booking crossing midnight or a window ending at midnight is handled | Windows accept `24:00`; a booking is split at local midnights and every piece must be inside a window |
| R4 | Daylight saving time is not mentioned | All instants are UTC; local wall-clock times are converted with `date-fns-tz`. Tested with `Europe/Paris` around DST changes |
| R5 | Status codes for each validation failure | `400` for malformed or rule-breaking input (past, slot grid, duration, horizon, capacity, opening hours); `409` for conflicts with existing state (overlap, blackout, booking limit, invalid transition); `404` for an inactive resource |
| R6 | OD-11 capacity model | One booking occupies the whole resource; `capacity` only limits attendees (kept as assumed) |
| R7 | OD-12 editing a booking's time | Not allowed: purpose and attendees only; the time changes by cancel and rebook |
| R8 | Who is notified when a `manual` resource has no manager | Administrators receive the "pending approval" notification |
| R9 | Section 18.2 shows three migrations | A fourth (`0004_api_functions.sql`) holds service-role functions that make multi-row operations atomic; a fifth (`0005_grants.sql`) was added at deployment (see P12) |
| R10 | Node.js 20 is named in section 8 | Node 20 reached end of life in April 2026. Code supports Node ≥ 20.12; Render and CI use Node 22 |
| R11 | Spec layout shows `src/routes/` and `src/pages/` in the web app | Kept the `features/` organisation (also listed in 18.2); routes are declared in `App.tsx` |

## Security and privacy risks identified

- **Service role key** must never reach the browser: it lives only in the
  API environment; the web bundle is checked to contain only the `anon` key.
- **Public availability** must not leak identities (FR-30): busy periods come
  from a `security definer` SQL function returning only start and end times.
- **RLS on every table**, with column-level grants so a user can only change
  their display name and the `read_at` of their own notifications.
- **Role escalation**: `/me` cannot change the role; an admin cannot change
  their own role; self-registration always creates a `member`.
- **Uploads** are checked by magic bytes, not by file name or MIME header.
- **Race conditions**: the database constraint is the single source of truth,
  and every state change is a conditional update on the expected status.

## Simplifications

| Area | Simplification | Why it is safe |
|---|---|---|
| Overlap check | No pre-check query: insert, then map SQL error `23P01` to `409 BOOKING_OVERLAP` | The constraint is authoritative (section 15.1); a pre-check would add a race window |
| Availability filter in the catalogue | Evaluated in memory for the page of resources | NFR-03 targets 200 resources; avoids a complex SQL query |
| Statistics | One SQL function (`admin_stats`) | One round trip, consistent counts |
| Scheduled work | One `pg_cron` job calling four idempotent functions in order | Easier to reason about ordering (expire → no-show → complete → remind) |
| Monorepo tooling | No npm workspaces; each app has its own lockfile | Render builds each `rootDir` with `npm ci` |
| Frontend state | TanStack Query cache + Supabase session; no global store | Server state is the only shared state |

## Deferred (not in the MVP)

- Optional GitHub OAuth sign-in (OD-13, still open).
- Account deletion and anonymisation (OD-08, still open).
- Everything in section 13.2: recurring bookings, waiting lists, email,
  iCal, CSV export, QR check-in, multi-campus, translations.

## Outcome

No requirement had to be dropped to fit the constraints. The points above
were applied during implementation and are listed again as deviations in
the README and in P13.
