# P14 Documentation

## Documentation set

| Document | Audience | Content |
|---|---|---|
| [`README.md`](../README.md) | developers, evaluators | overview, architecture, layout, local development, deployment, first admin, free-tier behaviour, tests, API overview, deviations |
| [`s26133_specifications.md`](../s26133_specifications.md) | everyone | P01 requirements, the reference for every check |
| [`.env.example`](../.env.example) | developers | every environment variable, with placeholders only |
| [`render.yaml`](../render.yaml) | operators | the two Render services, commented |
| [`supabase/migrations`](../supabase/migrations) | developers | the database, with requirement IDs in comments |
| [`.github/copilot-instructions.md`](../.github/copilot-instructions.md) | code assistants | project rules: specification as source of truth, allowed services, overlap handling, UTC and campus time, authorization, service key only in the API, validation, tests, code conventions |
| `docs/P02` – `docs/P13` | course evaluation | idea, review, plan, implementation, database, local setup, tests, integrations, reviews, deployment, debugging, verification |
| This file (P14) | users and administrators | user guide and documentation index |

Code is documented where it helps a reader: most domain functions and
service methods start with a comment naming the requirement they implement
(for example `/** FR-34: owner checks in from 10 minutes before start … */`),
and tests carry the requirement or acceptance number in their names.

## User guide

The application is at **https://campus-reservation-web.onrender.com**.
All times are shown in the campus time zone (Asia/Tokyo), which is also
written on the booking form.

> On the free hosting plan the server sleeps when nobody uses it. If you
> see "Waking up the server", wait up to a minute: the page continues on
> its own.

### Without an account

- **Resources** lists everything that can be booked. Search by keyword,
  filter by category or minimum capacity, or give a date with **From** and
  **To** times to see only the resources free then.
- Open a resource to see its photos, rules, opening hours, closures and the
  weekly timeline: hatched cells are booked, grey cells are closed. Names of
  people who booked are never shown.

### Creating an account

**Register** asks for a display name, an email address and a password (at
least 8 characters). The account works immediately; no confirmation email
is sent.

### Booking

1. Open a resource and pick a day on the weekly timeline (the arrows change
   the week).
2. Click the first slot, then the last slot you want. Busy, closed and past
   slots cannot be chosen. The form tells you straight away if the choice
   breaks a rule (too long, too short, too far ahead, over capacity).
3. Enter the **Purpose** and the number of **Attendees**, then **Book now**
   (or **Request booking** on a resource that needs approval).
4. On an automatic resource the booking is **Confirmed**. On a resource
   marked **Needs approval** it is **Pending** until a manager decides; you
   get a notification either way.

If someone books the same slot a moment before you, the form says so and
refreshes the free slots.

### Managing your bookings

**My bookings** has three tabs: Upcoming, Past and Cancelled.

- **Edit details** changes the purpose or the number of people. To change the time,
  cancel and book again.
- **Cancel** is possible until the start time and frees the slot at once.
- **Check in** is available from 10 minutes before the start until 15
  minutes after. Without check-in the booking becomes a **No-show** and the
  slot is released.

You can have at most 5 active (pending or confirmed) bookings.

### Notifications

The bell shows the number of unread notifications and updates live. A short
message also appears in the corner of the screen. Each notification links
to its booking. You are notified when a booking is confirmed, approved,
rejected, cancelled by someone else, expired or marked as a no-show, and 30
minutes before a confirmed booking starts.

### Profile

Change your display name, the theme (system, light, dark) and your
password.

## Resource manager guide

Managers are members an administrator assigned to one or more resources.
The **Manage** page shows:

- **Waiting for approval**: approve, or reject with a reason.
- **Today**: the day's bookings on your resources, with the booker's name.
- For each resource, **Manage** opens tabs for the schedule, details and
  rules, opening hours, photos (up to 3, JPEG/PNG/WebP, 5 MB each) and
  unavailability (closures). Administrators also see a Managers tab.

Adding a closure over existing bookings shows the bookings concerned and
asks for confirmation; they are then cancelled and their owners notified.
Cancelling a booking as a manager always requires a reason.

## Administrator guide

The **Admin** area has four pages:

| Page | What you can do |
|---|---|
| Overview | users, active resources, bookings per status, no-show rate and most booked resources for a chosen period |
| Users | search, change roles, suspend with a reason (future bookings are cancelled), reactivate |
| Resources | create, edit, deactivate resources; assign or remove managers; create, rename and delete categories (only empty ones) |
| Audit log | filter by action and target type |

You cannot change your own role, so there is always at least one
administrator. The first administrator is created with the SQL statement in
the README (section "First administrator").

## Maintenance notes

| Task | Where |
|---|---|
| Deploy, roll back, rotate keys, re-run the end-to-end checks | P11, section "Operating the deployment" |
| Add a database change | new file in `supabase/migrations`, then `db push --remote` (P07) |
| Known problems and their fixes | P12 |
| What is verified and what is not | P13 |
