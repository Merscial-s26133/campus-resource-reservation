# P02 Sample Application Idea

## Idea in one sentence

A web platform where members of one campus book shared resources (study
rooms, laboratory equipment, sports courts, projectors) in time slots, with
double booking made impossible by the database itself.

## Problem

Shared campus resources are usually booked on paper sheets, spreadsheets,
emails or chat groups. The result is:

- double bookings and arguments at the door;
- no reliable view of what is free right now or next week;
- reservations nobody uses, blocking people who needed the slot;
- no history of who used what, and no way to enforce rules such as
  "two hours maximum" or "only during opening hours".

## Users

| Role | What they need |
|---|---|
| Guest | See what exists and when it is free, without an account |
| Member | Book a free slot in a few clicks, see and cancel their bookings, be told when something changes |
| Resource manager | Define opening hours, rules and closures for their resources; approve requests for sensitive equipment |
| Administrator | Manage users, roles, categories and resources; see usage statistics and an audit trail |

## Core features

1. **Catalogue**: search by keyword, filter by category, capacity and "free
   between these times", detail page with photos, rules and a weekly
   availability calendar.
2. **Booking on a slot grid**: busy, closed and past slots are disabled;
   the rules (duration, horizon, capacity, opening hours, closures, personal
   limit) are checked live, then again on the server.
3. **No double booking**: a PostgreSQL exclusion constraint rejects any
   overlap, even for requests that arrive in the same millisecond.
4. **Two approval modes per resource**: `auto` (confirmed at once) or
   `manual` (pending until a manager decides).
5. **Lifecycle**: check-in window, automatic expiry of undecided requests,
   no-show release, completion, and a reminder 30 minutes before start.
6. **Real-time in-app notifications** with an unread counter.
7. **Administration**: users, roles, suspensions, categories, manager
   assignment, statistics and an audit log.

## Why this idea fits the course constraints

| Constraint | How the idea fits |
|---|---|
| Render and Supabase only, free plans | React static site and Express web service on Render; Postgres, Auth, Storage and Realtime on Supabase |
| No custom domain | Default `*.onrender.com` and `*.supabase.co` URLs |
| No email | Notifications are in-app only; sign-up needs no email confirmation |
| Scheduled work without paid cron | `pg_cron` inside Supabase runs the lifecycle jobs every minute |
| Real backend design to evaluate | Business rules, state machine, authorization and concurrency live in the API and the database |

## Example user stories

- As a student, I filter "Study rooms, 4+ people, free Tuesday 14:00–16:00"
  and book one in under a minute.
- As a lab technician, I mark the 3D printer as `manual` so every request
  waits for my approval, and I am notified when one arrives.
- As a member who could not come, I cancel my booking and the slot is free
  again immediately for others.
- As an administrator, I suspend an account that abuses bookings; its future
  bookings are cancelled and the action appears in the audit log.

## Out of scope for the first release

Native mobile apps, email, custom domains, payments, recurring bookings and
waiting lists, calendar sync, university SSO, multi-campus support and AI
recommendations (specification section 1.4).

## Result

The idea was formalised in [`s26133_specifications.md`](../s26133_specifications.md)
(P01) and is now implemented and deployed:

- Web app: https://campus-reservation-web.onrender.com
- API: https://campus-reservation-api.onrender.com/health
- Repository: https://github.com/Merscial-s26133/campus-resource-reservation
