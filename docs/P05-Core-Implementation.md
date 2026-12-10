# P05 Core Implementation

## Summary

The full MVP of the specification (section 13.1) is implemented: catalogue,
resource management, booking with every validation rule, approval modes,
lifecycle, real-time notifications, manager and administrator consoles.

| Part | Main files |
|---|---|
| Domain rules | `apps/api/src/domain/*.ts` |
| HTTP layer | `apps/api/src/routes/*.routes.ts`, `*.schema.ts` |
| Use cases | `apps/api/src/services/*.service.ts` |
| Data access | `apps/api/src/repositories/{supabase,memory}.repository.ts` |
| Web app | `apps/web/src/features/**`, `components/`, `lib/` |

## Booking creation (the critical path)

1. Zod validates the body (`resourceId`, `startTime`, `endTime`, `purpose`,
   `attendees`).
2. `authenticate` verifies the JWT; `requireActive` refuses suspended users.
3. The service loads the resource, opening hours, blackouts and the user's
   active booking count, then calls `validateBooking()`, which checks in this
   order: inactive (404), end after start, past, slot grid, duration,
   advance horizon, capacity, opening hours, blackout, personal limit.
4. The booking is **inserted directly**. If PostgreSQL raises `23P01`
   (exclusion constraint `bookings_no_overlap`), the API answers
   `409 BOOKING_OVERLAP`. There is no pre-check, so no race window.
5. Status is `confirmed` (auto) or `pending` (manual); the owner, or the
   resource managers (administrators if none), are notified.

## State machine

`transitions.ts` encodes table 4.5.1. Every change is a **conditional
update** (`updateBooking(id, expectedStatuses, patch)`): if another request
changed the status first, nothing is updated and the API returns
`409 INVALID_TRANSITION`. The domain function `transitionError()` returns a
precise reason, mapped to the client error as follows: transition not in the
table or booking already started → `409 INVALID_TRANSITION`; wrong actor →
`403 FORBIDDEN`; missing reason → `400 VALIDATION_ERROR`. Check-in outside
the window (10 minutes before start to `CHECKIN_GRACE_MINUTES` after) is
refused with a message saying whether it is too early or too late.

## Time handling

- Instants are stored as `timestamptz` (UTC).
- Opening hours are local wall-clock windows in `CAMPUS_TIMEZONE`; a booking
  is split at local midnights and each piece must be inside a window.
  `24:00` is accepted as a closing time.
- Availability (`GET /resources/:id/availability`, max 31 days) returns
  `open`, `busy`, `blackouts` and `free` periods.

## Authorization

Middleware chain (spec 9.2): `authenticate` → `requireActive` →
`requireRole(...)` → `requireResourceManager`. Ownership checks are in the
services (`canViewBooking`, `actorFor`). RLS repeats the rules in the
database.

## API endpoints (base `/api/v1`)

| Area | Endpoints |
|---|---|
| Health | `GET /health` |
| Profile | `GET /me`, `PATCH /me` |
| Categories | `GET /categories`, `POST /categories`, `PATCH /categories/:id`, `DELETE /categories/:id` |
| Resources | `GET /resources`, `GET /resources/:id`, `POST /resources`, `PATCH /resources/:id`, `POST /resources/:id/deactivate` |
| Photos | `POST /resources/:id/images`, `DELETE /resources/:id/images/:imageId` |
| Hours and closures | `PUT /resources/:id/opening-hours`, `GET/POST /resources/:id/blackouts`, `DELETE /resources/:id/blackouts/:blackoutId` |
| Managers | `PUT/DELETE /resources/:id/managers/:userId` |
| Availability | `GET /resources/:id/availability` |
| Bookings | `POST /bookings`, `GET /bookings`, `GET /bookings/:id`, `PATCH /bookings/:id`, `POST /bookings/:id/{cancel,check-in,approve,reject}` |
| Manager | `GET /manager/bookings` |
| Notifications | `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all` |
| Admin | `GET /admin/users`, `PATCH /admin/users/:id/role`, `POST /admin/users/:id/{suspend,reactivate}`, `GET /admin/stats`, `GET /admin/audit-log` |

Every error has the body `{ "error": { "code", "message", "details" } }`;
stack traces are never returned.

## Error codes

| HTTP | Codes |
|---|---|
| 400 | `VALIDATION_ERROR`, `PAST_START`, `NOT_ON_SLOT_GRID`, `INVALID_DURATION`, `TOO_FAR_IN_ADVANCE`, `CAPACITY_EXCEEDED`, `OUTSIDE_OPENING_HOURS` |
| 401 / 403 | `UNAUTHENTICATED`, `FORBIDDEN`, `ACCOUNT_SUSPENDED` |
| 404 | `NOT_FOUND` |
| 409 | `BOOKING_OVERLAP`, `BLACKOUT_PERIOD`, `BOOKING_LIMIT_REACHED`, `INVALID_TRANSITION`, `BLACKOUT_CONFLICT`, `CATEGORY_IN_USE`, `CATEGORY_EXISTS`, `IMAGE_LIMIT_REACHED` |
| 413 / 415 / 429 / 500 | `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`, `RATE_LIMITED`, `INTERNAL_ERROR` |

## Web application

| Page | Highlights |
|---|---|
| Home | What the platform does, categories, featured resources |
| Catalogue | Keyword, category, minimum capacity, "free on date between times"; filters kept in the URL |
| Resource | Photos, rules, opening hours, upcoming closures, weekly timeline (free / booked hatched / unavailable / closed) |
| Booking form | Slot grid: busy, closed, past and too-far slots disabled; live FR-23 checks; zone name shown; overlap race handled by refreshing the grid |
| My bookings | Upcoming / Past / Cancelled tabs; edit, cancel (with confirmation), check-in |
| Notifications | Bell with unread counter, Realtime toasts, mark one or all as read |
| Profile | Display name, theme (system/light/dark), password change |
| Manager | Approval queue, today's bookings, weekly schedule with booker names, details/rules, hours, photos, closures |
| Admin | Statistics, users (role, suspend, reactivate), resources and categories, manager assignment, audit log |

Every page has loading, empty and error states (section 6.5); destructive
actions use a confirmation dialog. When the free API is waking up, a banner
says so (NFR-07).

## Design

A "timetable" visual language: warm paper and ink colours with a vermilion
accent, hatched busy slots like a printed schedule, booking cards drawn as
ticket stubs. Fonts are self-hosted (Fraunces, Atkinson Hyperlegible chosen
for legibility, JetBrains Mono for times). Light and dark themes share the
same tokens.

## Code size and quality gates

- Strict TypeScript in both apps; ESLint (typescript-eslint, react-hooks).
- CI runs lint, type-check, tests and build for the API, the web app and the
  E2E project on every push.
