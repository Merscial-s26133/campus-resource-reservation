# P12 Debugging

Real problems met while building and deploying the project, in the order
they appeared. Each entry gives the symptom, the cause and the fix.

## D1. Form resolver type error on `slotMinutes`

- **Symptom:** `tsc` failed in `ResourceForm.tsx`: the Zod resolver type did
  not match the form values.
- **Cause:** the schema used a union of number literals (15, 30, 60) while
  the `<select>` produces strings.
- **Fix:** `z.enum(['15', '30', '60'])` in the form schema, converted with
  `Number()` on submit.

## D2. Missing React type imports and an unused lint directive

- **Symptom:** type-check errors on `React.ReactNode` and an ESLint warning
  about an unused `eslint-disable` comment in `BookingForm.tsx`.
- **Fix:** import `ReactNode` / `ReactElement` as types; remove the comment.

## D3. Push rejected: missing `workflow` scope

- **Symptom:** `git push` refused because the commit contains
  `.github/workflows/*.yml` and the GitHub token lacked the `workflow` scope.
- **Fix:** the owner ran `gh auth refresh -h github.com -s workflow`, then
  the push succeeded.

## D4. Deprecated Supabase CLI configuration

- **Symptom:** the CLI warned about `enable_signup` in `supabase/config.toml`.
- **Fix:** replaced with `[auth.email] enabled = true` (commit `4e92d32`).

## D5. `db push` connected to the local stack

- **Symptom:** `npx supabase db push` tried to reach `127.0.0.1:54322`.
- **Cause:** recent CLI versions push to the local database unless told
  otherwise.
- **Fix:** `db push --remote` (and `--include-seed` for the first push).

## D6. Every API read returned 500 after deployment

- **Symptom:** `/health` was fine, but `/api/v1/categories` and
  `/api/v1/resources` returned `500 INTERNAL_ERROR`.
- **Diagnosis:** a read-only query on the hosted database,
  `has_table_privilege(role, 'public.categories', 'select')`, returned
  `false` for `anon`, `authenticated` and `service_role`, while schema usage
  and function execution were granted.
- **Cause:** new Supabase projects no longer grant table privileges to
  `anon`, `authenticated` and `service_role` automatically for tables
  created by migrations. The local tests use the in-memory repository, so
  they could not catch it.
- **Fix:** migration `0005_grants.sql`: all privileges to `service_role`,
  `select` on catalogue tables to `anon`, `select` to `authenticated`, and
  `insert/update/delete` on the catalogue tables to `authenticated` (RLS
  still decides which rows). Commit `057a9e6`; pushed by the owner; all
  endpoints answered correctly afterwards.
- **Lesson:** run the integration suite against a new project before
  declaring a deployment ready.

## D7. Playwright: ambiguous label

- **Symptom:** journey 1 failed in run 48486075107: `getByLabel('Search')`
  resolved to two elements.
- **Cause:** the filter form has `aria-label="Search and filters"`, which
  also contains "Search".
- **Fix:** `getByLabel('Search', { exact: true })` and the same for other
  short labels.

## D8. Playwright: retries reused the same data

- **Symptom:** in the same run, Playwright's automatic retry repeated a
  journey with the e-mail address and time slot of the failed attempt,
  which can only fail again for the wrong reason (account exists, slot
  taken).
- **Fix:** test data includes `test.info().retry`, so each attempt uses a
  new address and a new slot.

## D9. Blank page when a live notification arrived (real bug)

- **Symptom:** journeys 2 and 3 failed in run 48486075107 with
  `locator.click: Timeout 30000ms exceeded` while waiting for a slot button.
  The page snapshot that Playwright saves on failure was empty: the
  application had gone blank. Both journeys had just created a booking,
  which inserts a notification and fires a Realtime toast.
- **Cause (found by reading the code):** `ToastProvider` was mounted in
  `main.tsx`, outside the router. A toast renders a React Router `<Link>`,
  which cannot render without the router context, so the first live
  notification threw during rendering and unmounted the whole application.
  Journey 1 never books, which is why the bug had not shown up before.
- **Fix:** `ToastProvider` moved inside the root route element in
  `App.tsx`, around `<Layout />`. A route `errorElement` (`CrashScreen`) was
  added so any future rendering error shows an error message and a link
  home instead of a blank page. Commit `fcf65e8`.
- **Verification:** run 48487113170: 5/5 journeys, no retries.

## D10. Automated secret setting refused

- **Symptom:** setting GitHub secrets from the assistant's session was
  refused by the permission system.
- **Resolution:** not worked around. The owner set the four secrets in
  the GitHub interface. Secrets are always entered by the owner.

## D11. Resource page wider than a phone screen

- **Symptom:** found while preparing P13. A Playwright check at 375 × 812
  on the deployed site showed `/`, `/resources`, `/sign-in` and `/register`
  fitting the screen, but the resource detail page was 626 px wide, so the
  phone had to zoom out or scroll sideways.
- **Diagnosis:** a script listed the elements whose right edge passed
  375 px: the weekly timeline section (610 px) and its grid column.
- **Cause:** the timeline has `min-w-[36rem]` inside an `overflow-x-auto`
  wrapper, which should scroll. But grid items default to
  `min-width: auto`, so the single mobile grid column grew to the
  timeline's width instead of letting the wrapper scroll.
- **Fix:** the five two-column page layouts (resource detail, catalogue,
  dashboard, manager dashboard, admin resources) give their children
  `min-width: 0` (`[&>*]:min-w-0`). Commit `893be7f`; the same check was run
  again on the redeployed site (P13, criterion 20).

## Debugging approach used

1. Reproduce with the smallest request (`curl` on one endpoint, one
   Playwright journey).
2. Read the server log or the browser console before changing code.
3. Fix the cause, not the test; a test is changed only when the test itself
   is wrong (D7, D8).
4. Add a guard where a whole class of bugs is possible (D9: `errorElement`).
5. Re-run the full suite and record the run ID.
