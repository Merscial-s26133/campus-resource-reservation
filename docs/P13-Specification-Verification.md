# P13 Specification Verification

Verification of the implementation against `s26133_specifications.md`,
section 14 (acceptance criteria), on 2026-12-10, on the deployed system.
No acceptance result is fabricated: each status points to a test, a CI run
or a check that was actually performed. Test names are quoted from the code
so they can be found with a text search.

Abbreviations: **U** API unit tests, **A** API endpoint tests, **I**
integration tests on Supabase, **E** Playwright journeys on the deployed
site, **M** manual or scripted check. I and E passed in runs 48487113170
and 48490388587; the second ran after the last code change.

## Acceptance criteria (section 14)

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | Guest can browse, search and filter without an account | Passed | A: "FR-08 acceptance 1", "FR-09", "FR-10" (×2); E1 "guest browses, searches, filters and opens a resource" |
| 2 | Registration gives an immediate member | Passed | I1 "registration creates a member profile (trigger)"; E2 registers and books right away |
| 3 | Guest cannot book: 401 | Passed | A: "acceptance 3: a guest gets 401"; M: `curl -X POST /api/v1/bookings` on production → 401 |
| 4 | Booking on an `auto` resource is `confirmed` | Passed | A: "FR-24 acceptance 4"; I3; E2 |
| 5 | Booking on a `manual` resource is `pending` until a decision | Passed | A: "FR-24 acceptance 5", "FR-31 acceptance 11", "FR-32"; I3; E3 |
| 6 | Overlap rejected with 409 `BOOKING_OVERLAP` | Passed | A: "FR-21 acceptance 6"; constraint `bookings_no_overlap` present in production |
| 7 | Ten simultaneous requests → exactly one success | Passed | A: "NFR-13 acceptance 7" (in memory); I2 against the real constraint: one 201, nine 409; E4 two browsers |
| 8 | Each invalid booking rejected with its specific code | Passed | U: `bookingRules.test.ts` (29 tests: past, grid, duration, horizon, hours, blackout, capacity, limit); A: "acceptance 8" (`BLACKOUT_PERIOD`) |
| 9 | Member cannot read, edit or cancel another's booking | Passed | A: "FR-29 acceptance 9" and two more "acceptance 9" tests; I4 (RLS with the anon key) |
| 10 | Own cancellation frees the slot immediately | Passed | A: "FR-27 acceptance 10"; E2 |
| 11 | Managers decide only on resources they manage | Passed | A: "acceptance 11: a manager cannot decide on a resource they do not manage" |
| 12 | Undecided pending → `expired` | Passed | U transitions; I6 runs `expire_pending()` on the real database; M: `booking-lifecycle` job, 53 successful runs, last one 34 s before the check |
| 13 | No check-in → `no_show` after grace | Passed | I6 (`mark_no_shows()`); same job evidence |
| 14 | Checked-in → `completed` after end | Passed | I6 (`complete_bookings()`); same job evidence |
| 15 | Real-time notifications for FR-40 events | Passed, with a limit | Creation of all 8 notification types is asserted: confirmed, pending approval, approved, rejected, cancelled (A); expired, no-show, reminder (I6, on the real database). Live delivery through Supabase Realtime is shown in E3 (the member's page reacts to the approval). Not every type was watched live in a browser; all use the same table and subscription |
| 16 | Public availability never shows identity or purpose | Passed | A: "FR-25 acceptance 16"; I5 checks the real RPC output |
| 17 | Admin creates a resource, assigns a manager, changes a role, suspends a user | Passed | A: "FR-14 acceptance 17", "FR-20 acceptance 17", "FR-43 acceptance 17"; E5 |
| 18 | Suspension cancels future bookings | Passed | A: "FR-07 acceptance 18"; I7 |
| 19 | Important actions in the audit log | Passed | A: "FR-45 acceptance 19" and audited actions in resource, booking and admin tests; I7 |
| 20 | Usable on desktop and mobile | Passed after a fix | E at desktop size. M: Playwright at 375 × 812 on the deployed site, pages `/`, `/resources`, `/sign-in`, `/register`, resource detail. The first check found the resource page 626 px wide; fixed in `893be7f` (P12, D11) and re-checked. Signed-in pages were not checked at mobile width |
| 21 | Automated tests cover rules, transitions, permissions, concurrency | Passed | 173 API tests in CI on every push; see P08 |
| 22 | Deployed on Render + Supabase, no custom domain, journeys work | Passed | `*.onrender.com` and `*.supabase.co` only; E 5/5 and I 7/7 on production (runs 48487113170 and 48490388587) |

**Result: 22 of 22 criteria demonstrated**, with the limits stated for 15
and 20.

## Non-functional requirements

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| NFR-01 | Responsive | Passed (public pages) | criterion 20 |
| NFR-02 | Usability of forms | Passed | labelled fields, inline Zod messages, specific API error messages |
| NFR-03 | < 500 ms p95 at 200 resources / 20,000 bookings | Not tested at that scale | With 6 resources, measured from the test machine including network: median 0.43 s, p95 0.59–0.60 s |
| NFR-04 | Security | Passed | P10 checklist |
| NFR-05 | Privacy | Passed | criteria 9 and 16; RLS |
| NFR-06 | Accessibility (WCAG 2.2 AA where practical) | Partly verified | labels and `aria` attributes, `role="alert"` on errors, alt text, native `<dialog>`, keyboard-reachable controls. No automated audit or screen-reader test was run |
| NFR-07 | Cold starts handled | Implemented, not timed in a test | `/health` ping on load and a "Waking up the server" banner when a request takes more than 2.5 s; error states with retry |
| NFR-08 | Maintainability | Passed | strict TypeScript, ESLint, layered modules |
| NFR-09 | Testability | Passed | P08 |
| NFR-10 | Chrome, Firefox, Safari, Edge | Partly tested | Chromium and Chrome only |
| NFR-11 | Integrity in the database | Passed | exclusion constraint, foreign keys, checks, conditional status updates |
| NFR-12 | Auditability | Passed | criterion 19 |
| NFR-13 | Concurrency | Passed | criterion 7 |
| NFR-14 | Free plans | Passed | Render free, Supabase free |

## Functional requirements

All 48 functional requirements (FR-01 to FR-48) are implemented. Their tests
carry the requirement ID in the test name (for example
`it('FR-21 acceptance 6: …')`). FR-04 (password change) and FR-11 (sort by
name) have no test named after them: FR-04 is a direct Supabase Auth call
from the profile page, and FR-11 is covered by "FR-08 acceptance 1: guests
browse active resources, sorted by name".

## Deviations from the specification

| Item | Specification | Implementation | Reason |
|---|---|---|---|
| Node.js | 20 | 22 on Render and CI (code supports ≥ 20.12) | Node 20 is end-of-life |
| Error codes | list in 10.2 | extra codes listed in P05 | needed for blackouts, categories, uploads, rate limits |
| Migrations | three files | five (`0004` atomic functions, `0005` grants) | atomicity; privileges on new Supabase projects |
| Blackout confirmation | "requires confirmation" | `409 BLACKOUT_CONFLICT`, then `?confirm=true` | API shape not specified |

## Open decisions left as they are

OD-08 (account deletion and anonymisation) and OD-13 (GitHub OAuth) remain
open and are not implemented. All other open decisions follow the proposed
values of section 15.
