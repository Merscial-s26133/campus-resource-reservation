# P08 Functional Testing

## Summary (2026-12-10)

| Suite | Command | Environment | Result |
|---|---|---|---|
| API unit | `npm test` in `apps/api` | in-memory, fake clock | 69 passed |
| API endpoints | same run | Supertest + in-memory repository | 104 passed |
| Web unit | `npm test` in `apps/web` | Vitest | 5 passed |
| Integration | `npm run test:integration` | production Supabase project | 7 passed |
| End-to-end | `npx playwright test` | deployed Render site, Chromium | 5 passed |
| **Total** | | | **190 passed, 0 failed** |

The first two lines are one Vitest run: 173 tests in 7 files. They run in CI
on every push. Integration and end-to-end tests use the real services and
run on demand in the **Integration & E2E** workflow.

## API unit tests (`apps/api/src/tests/unit`)

| File | Tests | Covers |
|---|---|---|
| `bookingRules.test.ts` | 29 | FR-23 rules one by one and their order; check-in window (FR-34) |
| `transitions.test.ts` | 20 | every row of table 4.5.1, forbidden transitions, actors, reasons, start time |
| `availability.test.ts` | 11 | opening hours in campus time, midnight and `24:00`, DST (`Europe/Paris`), busy/free periods |
| `permissions.test.ts` | 9 | role checks, manager of a resource, booking visibility |

## API endpoint tests (`apps/api/src/tests/api`)

| File | Tests | Highlights |
|---|---|---|
| `bookings.test.ts` | 45 | 401 for guests; auto → `confirmed`, manual → `pending`; overlap → `409 BOOKING_OVERLAP`; back-to-back allowed; **ten simultaneous requests → one 201, nine 409**; blackout, capacity, booking limit; another member cannot read, edit or cancel; cancel frees the slot; check-in window; approval only by the assigned manager; rejection needs a reason |
| `resources.test.ts` | 36 | public catalogue sorted by name, search, filters (category, capacity, free time range), pagination; inactive resources hidden; admin-only creation and deactivation; manager edits only own resources; photo upload checked by content (fake PNG → 415, > 5 MB → 413, 4th photo refused); opening hours; blackout confirmation cancels and notifies; manager assignment; public availability without identity or purpose |
| `accounts.test.ts` | 23 | `/me` read and update, role cannot be changed through `/me`; categories (duplicate, in use → 409); notifications read one / all, not another user's; admin users, role change, self-demotion refused, suspension cancels future bookings, reactivation; statistics; audit filters; standard error body, malformed JSON, helmet and CORS headers |

The endpoint tests use the real Express app built by `createApp()`, with an
in-memory repository that reproduces the exclusion constraint, so the
concurrency case is checked without a database.

## Web unit tests (`apps/web/src/lib/slots.test.ts`)

1. Builds one slot per step inside opening hours, in campus time.
2. Marks busy and blackout slots.
3. A closed day has no slots.
4. Validates a selection like FR-23 (live feedback in the form).
5. Computes the UTC bounds of a Tokyo day.

## Integration tests against Supabase (`apps/api/src/tests/integration`)

| # | Test | Proves |
|---|---|---|
| 1 | Registration creates a `member` profile (trigger) and `/me` returns it | FR-01, FR-02 |
| 2 | 10 parallel requests for one slot give one 201 and nine 409 | FR-21, NFR-13, using the real exclusion constraint |
| 3 | Auto and manual modes, manager approval and notification | FR-24, FR-31, FR-32 |
| 4 | A member cannot read another member's booking or notifications directly with the anon key | RLS, FR-29 |
| 5 | Public availability never contains `user_id` or `purpose` | FR-30 |
| 6 | Scheduled jobs apply expiry, no-show, completion and reminders, and are idempotent | FR-35 – FR-37, FR-40 |
| 7 | Suspension cancels future bookings and is audited | FR-07, FR-44 |

Test data is tagged and removed after the run. A read-only check after the
final run found no test user, booking or resource left in the database.

## End-to-end journeys (`e2e/tests/journeys.spec.ts`)

| # | Journey (spec section 11.3) |
|---|---|
| 1 | Guest browses, searches, filters and opens a resource |
| 2 | Member registers, books an `auto` resource, sees it in My bookings and cancels it |
| 3 | Member books a `manual` resource, the manager approves, the member is notified live |
| 4 | Two browsers book the same slot: only one succeeds, the other sees the conflict message |
| 5 | Administrator creates a resource, assigns a manager and suspends a user |

## CI evidence (GitHub Actions)

| Run | Workflow | Trigger | Result |
|---|---|---|---|
| 48481817079 | CI | push, initial commit | Success |
| 48481933521 | CI | push | Success |
| 48482845744 | CI | push | Success |
| 48485005962 | CI | push | Success |
| 48486075107 | Integration & E2E | manual | **Failure**: integration 7/7 passed, Playwright 2/5 passed (see P12) |
| 48486990483 | CI | push, blank-page fix | Success |
| 48487113170 | Integration & E2E | manual | **Success**: integration 7/7, Playwright 5/5, no retries |
| 48489634934 | CI | push, mobile layout fix | Success |
| 48490371367 | CI | push, documents and new notification assertions | Success |
| 48490388587 | Integration & E2E | manual | **Success**: integration 7/7 (with the new expiry and no-show notification checks), Playwright 5/5; test data removed afterwards |

## Manual checks on the deployed site

| Check | Result |
|---|---|
| `GET /health` | `200 {"status":"ok"}` |
| Catalogue and availability (Tokyo times) | correct |
| `POST /api/v1/bookings` without token | `401 UNAUTHENTICATED` |
| CORS from another origin | refused; only the web origin is allowed |
| Web bundle | contains the anon key only, no service role key |
| Warm response time from the test machine, 20 requests each | catalogue p95 0.59 s, availability p95 0.60 s (includes network) |
| Mobile width (Playwright, 375 × 812, public pages) | first run: resource page 626 px wide (P12, D11); after the fix: no horizontal overflow |
| `pg_cron` job `booking-lifecycle` | 53 successful runs, none failed, last run 34 s before the check |

## Not tested

- Browsers other than Chromium/Chrome (Firefox, Safari, Edge).
- Performance at the NFR-03 scale (200 resources, 20,000 bookings).
- A formal accessibility audit with an automated tool or screen reader.
