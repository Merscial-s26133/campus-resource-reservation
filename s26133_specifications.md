# Campus Resource Reservation Platform

## Software Requirements Specification (SRS)

  Document field          Value
  ----------------------- ----------------------------------------------
  Project                 Campus Resource Reservation Platform
  Document                `s26133_specifications.md`
  Course                  Advanced Computer Software
  Specification phase     P01 --- Specification & Design
  Version                 0.1 --- Draft for review
  Status                  Awaiting approval
  Language                English
  Implementation status   Not started

> **Review notice:** This document defines the requirements, data model, API
> and deployment constraints of the project. Items marked **Assumption**,
> **Proposed**, or **Open decision** are not yet confirmed. No
> implementation is authorized by this draft.
>
> **Note for GitHub Copilot and other code generators:** Section 18 contains
> explicit generation rules, the target repository layout and the required
> build order. Sections 4, 5, 9 and 10 are the normative sources for
> behavior, data and API. When two sections seem to conflict, the
> *Confirmed Product Decisions* (section 3) win.

------------------------------------------------------------------------

## 1. Project Overview

### 1.1 Purpose

The Campus Resource Reservation Platform is a responsive web application that
lets members of a campus community reserve shared resources such as study
rooms, laboratory equipment, sports courts, and projectors. Resource managers
publish resources and define when and how they can be booked. Members search
availability and book time slots. The system guarantees that two bookings for
the same resource can never overlap.

### 1.2 Problem Statement

Shared campus resources are usually booked through paper sheets, spreadsheets,
emails, or messaging groups. This causes double bookings, unclear availability,
unused reservations that block others, and no history of who used what and
when.

The application centralizes resources and availability, enforces booking rules
automatically, and gives managers and administrators the tools to approve,
monitor, and audit usage.

### 1.3 Project Goals

-   Provide a searchable catalogue of bookable resources with live availability.
-   Make double booking impossible, enforced by the database and not only by application code.
-   Allow members to create, view, and cancel their own bookings.
-   Allow resource managers to define opening hours, booking rules, and an optional approval step.
-   Release unused reservations automatically (expiry and no-show handling).
-   Notify users in the application about relevant booking events in real time.
-   Give administrators tools to manage users, resources, and audit history.
-   Run entirely on **Render and Supabase**, with **no custom domain** and no domain management.
-   Deliver a usable experience on desktop, tablet, and mobile browsers.

### 1.4 Out of Scope for the Initial Release

Unless added later, the first release will not include:

- Native iOS or Android applications.
- Email notifications of any kind (they would require a verified sending domain).
- Custom domain names, DNS configuration, or custom TLS certificates.
- Payments, deposits, or paid resources.
- Recurring (repeating) bookings and waiting lists.
- Calendar synchronization (Google, Outlook, iCal feeds).
- Integration with university identity or single sign-on systems.
- Multi-campus or multi-tenant support (one deployment serves one campus).
- AI-based recommendation or optimization.

------------------------------------------------------------------------

## 2. Stakeholders and User Roles

### 2.1 Guest

A guest is any visitor who has not signed in.

Guests can:
- Browse the resource catalogue.
- Search and filter resources.
- View resource details, photos, opening hours, and public availability (time slots shown only as "busy" or "free", never who booked them).
- Register or sign in.

Guests cannot:
- Create, view, or cancel bookings.
- See any user's identity or private data.

### 2.2 Member

A member is a registered user with an active account.

Members can:
- Do everything a guest can do.
- Create a booking request for an available time slot of an active resource.
- View, edit (within rules), and cancel their own bookings.
- Check in to a confirmed booking when it starts.
- View their booking history and their notifications.
- Update their own profile and preferences.

**Assumption:** All registered users are members by default; there is no
university-membership verification in the MVP (see OD-01).

### 2.3 Resource Manager

A resource manager is a member who has been assigned to one or more resources
by an administrator.

Managers can:
- Do everything a member can do.
- Edit the details, photos, opening hours, blackout periods, and booking rules of the resources they manage.
- Approve or reject pending booking requests on the resources they manage.
- Cancel any booking on their resources, with a reason.
- View the schedule and booking history of the resources they manage.

Managers cannot manage resources they are not assigned to.

### 2.4 Administrator

Administrators are trusted users responsible for platform operation.

Administrators can:
- Do everything a manager can do, on every resource.
- Create, deactivate, and delete resources and categories.
- Assign and remove resource managers.
- Promote or demote users between roles.
- Suspend and reactivate user accounts.
- View platform statistics.
- View the audit log.

**Confirmed:** Public self-registration never grants a role above member.
The first administrator is created by a bootstrap rule described in section 9.3.

------------------------------------------------------------------------

## 3. Confirmed Product Decisions

  ---------------------------------------------------------------------------
  Area                     Confirmed decision
  ------------------------ --------------------------------------------------
  Hosting                  Only Render and Supabase may be used. No other
                           paid or third-party service is required.

  Domain                   No custom domain. The application is reached at
                           the default `*.onrender.com` address, and the
                           database/auth at the default `*.supabase.co`
                           address.

  Access                   Anyone can browse resources; only registered
                           users can book.

  Platform                 Responsive web application

  Authentication           Supabase Auth with email and password. Email
                           confirmation is disabled because no custom SMTP
                           provider or sending domain is available. Optional
                           sign-in with GitHub (OAuth) may be added.

  Notifications            In-app only, delivered in real time with Supabase
                           Realtime. No email.

  Booking conflicts        Overlapping bookings are rejected by a PostgreSQL
                           exclusion constraint, not only by application code.

  Approval                 Each resource is configured as either `auto`
                           (confirmed immediately) or `manual` (pending until
                           a manager decides).

  Scheduled jobs           Run inside Supabase with `pg_cron`, so no paid Render
                           cron job is required.

  Time handling            All timestamps are stored in UTC (`timestamptz`).
                           Opening hours are evaluated in the campus time zone
                           given by the `CAMPUS_TIMEZONE` setting.

  Technology stack         React + TypeScript (Vite), Node.js + Express +
                           TypeScript, Supabase (PostgreSQL, Auth, Storage,
                           Realtime). Hosted on Render.

  Specification language   English specification; English user interface
  ---------------------------------------------------------------------------

------------------------------------------------------------------------

## 4. Functional Requirements

Requirements have IDs so that code, tests, and commits can reference them
(for example `// FR-21`, `it('FR-21 rejects overlapping bookings')`).

### 4.1 Registration and Authentication

-   **FR-01 --- Registration:** The system shall allow a visitor to create an account with display name, email address, and password.
-   **FR-02 --- Immediate activation:** A new account shall be active immediately after registration, without email confirmation, with the role `member`.
-   **FR-03 --- Sign in and sign out:** Users shall be able to sign in and sign out securely.
-   **FR-04 --- Password change:** A signed-in user shall be able to change their password.
-   **FR-05 --- Profile:** Users shall be able to view and update their display name and preferred theme.
-   **FR-06 --- Role enforcement:** The system shall distinguish guests, members, managers, and administrators and enforce their permissions on the server.
-   **FR-07 --- Suspended accounts:** A suspended user shall not be able to create bookings or perform write actions. Existing future bookings of a suspended user shall be cancelled automatically.

### 4.2 Resource Catalogue

-   **FR-08 --- Public browsing:** Guests and members shall be able to browse active resources without signing in.
-   **FR-09 --- Search:** Users shall be able to search resources by keyword in name, description, and location.
-   **FR-10 --- Filters:** Users shall be able to filter resources by category, capacity (minimum), and availability on a chosen date and time range.
-   **FR-11 --- Sorting:** Resources shall be sortable by name.
-   **FR-12 --- Resource details:** Each resource shall have a detail page showing name, category, description, location, capacity, photos, opening hours, booking rules, and an availability calendar.
-   **FR-13 --- Inactive resources:** Deactivated resources shall not appear in public listings or accept new bookings. Existing bookings remain visible to their owners.

### 4.3 Resource Management

-   **FR-14 --- Create resource:** An administrator shall be able to create a resource with category, name, description, location, capacity, and booking rules.
-   **FR-15 --- Booking rules:** Each resource shall define: `approval_mode` (`auto` or `manual`), `slot_minutes` (booking granularity), `min_duration_minutes`, `max_duration_minutes`, and `max_advance_days`.
-   **FR-16 --- Opening hours:** Each resource shall define weekly opening hours (one or more time windows per weekday). Bookings outside opening hours shall be rejected.
-   **FR-17 --- Blackout periods:** Managers shall be able to define blackout periods (maintenance, holidays) during which the resource cannot be booked. Creating a blackout over existing bookings shall require the manager to confirm the cancellation of those bookings, which are then cancelled with a notification.
-   **FR-18 --- Photos:** A manager shall be able to attach up to 3 photos to a resource (JPEG, PNG, or WebP, at most 5 MB each). The system shall validate file type and size.
-   **FR-19 --- Categories:** Administrators shall be able to create, rename, and delete categories. A category with resources cannot be deleted.
-   **FR-20 --- Manager assignment:** Administrators shall be able to assign managers to a resource and remove them.

### 4.4 Booking

-   **FR-21 --- No overlap:** The system shall never allow two bookings with status `pending` or `confirmed` to overlap in time on the same resource. This shall be enforced by a database exclusion constraint, and a violation shall be returned to the client as HTTP 409.
-   **FR-22 --- Create booking:** A signed-in, active member shall be able to create a booking by selecting a resource, a start time, an end time, a purpose, and the number of attendees.
-   **FR-23 --- Validation:** A booking shall be rejected when any of these is true: the resource is inactive; the start is in the past; start or end is not aligned to `slot_minutes`; the duration is below `min_duration_minutes` or above `max_duration_minutes`; the start is later than `max_advance_days` from now; the period is not entirely inside opening hours; the period overlaps a blackout; attendees exceed capacity; the user already has the maximum number of active bookings (`MAX_ACTIVE_BOOKINGS_PER_USER`, default 5).
-   **FR-24 --- Initial status:** A valid booking shall be created as `confirmed` when the resource has `approval_mode = auto`, and as `pending` when it has `approval_mode = manual`.
-   **FR-25 --- Availability query:** The system shall return, for a resource and a date range, the free and busy periods, computed from opening hours, blackouts, and active bookings.
-   **FR-26 --- My bookings:** Members shall be able to list their bookings, filterable by status and date, in a "My bookings" view.
-   **FR-27 --- Cancel own booking:** A member shall be able to cancel their own `pending` or `confirmed` booking before its start time. Cancelling frees the time slot immediately.
-   **FR-28 --- Edit own booking:** A member shall be able to change the purpose and attendees of their own future booking. Changing the time is done by cancelling and rebooking.
-   **FR-29 --- Ownership enforcement:** A member shall not be able to view details of, edit, or cancel another member's booking.
-   **FR-30 --- Public availability privacy:** Public availability shall show only periods marked busy, never the booker's identity or purpose.

### 4.5 Approval, Check-in, and Lifecycle

-   **FR-31 --- Review pending requests:** Managers shall see pending bookings for the resources they manage and shall be able to approve or reject each of them.
-   **FR-32 --- Decision:** Approving a booking sets it to `confirmed`. Rejecting it sets it to `rejected` and requires a reason. The decision maker and time shall be stored.
-   **FR-33 --- Manager cancellation:** A manager or administrator shall be able to cancel any `pending` or `confirmed` booking on their resources with a mandatory reason.
-   **FR-34 --- Check-in:** A member shall be able to check in to their `confirmed` booking from 10 minutes before its start until `CHECKIN_GRACE_MINUTES` (default 15) after its start.
-   **FR-35 --- Pending expiry:** A `pending` booking not decided before its start time shall be set to `expired` automatically.
-   **FR-36 --- No-show:** A `confirmed` booking without check-in, `CHECKIN_GRACE_MINUTES` after its start time, shall be set to `no_show` automatically and its remaining time released.
-   **FR-37 --- Completion:** A checked-in booking whose end time has passed shall be set to `completed` automatically.
-   **FR-38 --- Status lifecycle:** Booking status changes shall follow the transition table in section 4.5.1 and all other transitions shall be rejected.

#### 4.5.1 Booking State Transitions

  From          To           Actor                         Condition
  ------------- ------------ ----------------------------- ---------------------------------
  (new)         `confirmed`  system                        resource is `auto`
  (new)         `pending`    system                        resource is `manual`
  `pending`     `confirmed`  manager, admin                approval
  `pending`     `rejected`   manager, admin                reason required
  `pending`     `cancelled`  owner, manager, admin        before start time
  `pending`     `expired`    system (scheduled job)        start time reached without decision
  `confirmed`   `cancelled`  owner, manager, admin        before start time; reason required for manager/admin
  `confirmed`   `no_show`    system (scheduled job)        no check-in after grace period
  `confirmed`   `completed`  system (scheduled job)        checked in and end time passed

  Terminal statuses are `rejected`, `cancelled`, `expired`, `no_show`, and `completed`.

### 4.6 Notifications

-   **FR-39 --- In-app notifications:** The system shall provide a notification area with an unread counter, updated in real time without page reload (Supabase Realtime).
-   **FR-40 --- Notification events:** Notifications shall be created for: booking confirmed, booking pending approval (to managers), booking approved, booking rejected, booking cancelled by someone else, booking expired, no-show recorded, and a reminder 30 minutes before a confirmed booking starts.
-   **FR-41 --- Notification links:** Each notification shall link to the relevant booking or resource.
-   **FR-42 --- Mark as read:** Users shall be able to mark one or all notifications as read.

### 4.7 Administration and Dashboards

-   **FR-43 --- User management:** Administrators shall be able to list and search users, change roles, and suspend or reactivate accounts, with a reason for suspension.
-   **FR-44 --- Audit trail:** Important actions (role change, suspension, resource creation or deactivation, manager assignment, manager or admin cancellation, approval and rejection) shall be recorded with actor, action, target, reason, and timestamp.
-   **FR-45 --- Audit view:** Administrators shall be able to view and filter the audit log.
-   **FR-46 --- Member dashboard:** Members shall see their upcoming bookings, pending requests, and recent notifications.
-   **FR-47 --- Manager dashboard:** Managers shall see pending requests and today's schedule for their resources.
-   **FR-48 --- Admin statistics:** Administrators shall see counts of users, active resources, bookings per status, no-show rate, and the most booked resources over a selectable period.

------------------------------------------------------------------------

## 5. Data Requirements

The following is the target schema for PostgreSQL on Supabase. Migrations shall
be stored as SQL files in `supabase/migrations/`. Names use `snake_case`.

### 5.1 Entities

  ----------------------------------------------------------------------------
  Entity                  Purpose                  Main attributes
  ----------------------- ------------------------ ---------------------------
  `profiles`              Application profile of   id (= auth.users.id),
                          each Supabase Auth user  display_name, role,
                                                   account_status,
                                                   suspension_reason,
                                                   created_at

  `categories`            Resource categories      id, name (unique)

  `resources`             Bookable resource        id, category_id, name,
                                                   description, location,
                                                   capacity, approval_mode,
                                                   slot_minutes,
                                                   min_duration_minutes,
                                                   max_duration_minutes,
                                                   max_advance_days,
                                                   is_active, created_by,
                                                   created_at, updated_at

  `resource_images`       Photos of a resource     id, resource_id,
                                                   storage_path, position

  `resource_managers`     Managers assigned to a   resource_id, user_id
                          resource

  `opening_hours`         Weekly opening windows   id, resource_id, weekday
                                                   (0 = Sunday ... 6 =
                                                   Saturday), opens_at,
                                                   closes_at

  `blackouts`             Unavailable periods      id, resource_id,
                                                   start_time, end_time,
                                                   reason, created_by

  `bookings`              A reservation            id, resource_id, user_id,
                                                   start_time, end_time,
                                                   purpose, attendees,
                                                   status, decided_by,
                                                   decided_at,
                                                   decision_reason,
                                                   checked_in_at,
                                                   created_at, updated_at

  `notifications`         In-app notification      id, recipient_id, type,
                                                   title, body, booking_id,
                                                   resource_id, read_at,
                                                   created_at

  `audit_log`             Administrative history   id, actor_id, action,
                                                   target_type, target_id,
                                                   reason, created_at
  ----------------------------------------------------------------------------

### 5.2 Reference SQL (normative for constraints)

Copilot shall implement the schema below as the first migration. Column
details not shown here may be completed sensibly, but constraints shown here
are mandatory.

```sql
create extension if not exists btree_gist;
create extension if not exists pgcrypto;

create type user_role      as enum ('member', 'manager', 'admin');
create type account_status as enum ('active', 'suspended');
create type approval_mode  as enum ('auto', 'manual');
create type booking_status as enum
  ('pending','confirmed','rejected','cancelled','expired','completed','no_show');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 60),
  role user_role not null default 'member',
  account_status account_status not null default 'active',
  suspension_reason text,
  created_at timestamptz not null default now()
);

create table categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);

create table resources (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references categories(id) on delete restrict,
  name text not null check (char_length(name) between 2 and 100),
  description text not null default '',
  location text not null,
  capacity int not null check (capacity >= 1),
  approval_mode approval_mode not null default 'auto',
  slot_minutes int not null default 30 check (slot_minutes in (15, 30, 60)),
  min_duration_minutes int not null default 30 check (min_duration_minutes > 0),
  max_duration_minutes int not null default 240,
  max_advance_days int not null default 30 check (max_advance_days between 1 and 365),
  is_active boolean not null default true,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (max_duration_minutes >= min_duration_minutes)
);

create table opening_hours (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references resources(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  opens_at time not null,
  closes_at time not null,
  check (closes_at > opens_at)
);

create table blackouts (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references resources(id) on delete cascade,
  start_time timestamptz not null,
  end_time timestamptz not null,
  reason text not null,
  created_by uuid references profiles(id),
  check (end_time > start_time)
);

create table bookings (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references resources(id) on delete restrict,
  user_id uuid not null references profiles(id) on delete restrict,
  start_time timestamptz not null,
  end_time timestamptz not null,
  purpose text not null check (char_length(purpose) between 3 and 300),
  attendees int not null default 1 check (attendees >= 1),
  status booking_status not null,
  decided_by uuid references profiles(id),
  decided_at timestamptz,
  decision_reason text,
  checked_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time),
  -- FR-21: no two active bookings may overlap on the same resource
  constraint bookings_no_overlap exclude using gist (
    resource_id with =,
    tstzrange(start_time, end_time, '[)') with &&
  ) where (status in ('pending', 'confirmed'))
);

create index bookings_user_idx     on bookings (user_id, start_time desc);
create index bookings_resource_idx on bookings (resource_id, start_time);
create index bookings_status_idx   on bookings (status, start_time);
```

`resource_images`, `resource_managers`, `notifications`, and `audit_log` follow
the attributes in section 5.1. `resource_managers` has the composite primary
key `(resource_id, user_id)`. `notifications.type` is a text column restricted
by a check constraint to the event names of FR-40.

### 5.3 Relationships

-   One category has many resources; a category with resources cannot be deleted.
-   One resource has many images, opening-hour windows, blackouts, and bookings.
-   One resource has many managers; one user can manage many resources.
-   One user has many bookings and many notifications.
-   One booking belongs to exactly one resource and one user.

### 5.4 Row Level Security (RLS)

RLS shall be enabled on every table in the `public` schema. Policies:

  Table             Select                                Write
  ----------------- ------------------------------------- ------------------------------------
  `profiles`        own row; admins all                   own `display_name` only
  `categories`      everyone                              admin
  `resources`       everyone (active only for non-staff)  admin; manager for assigned resources
  `opening_hours`   everyone                              admin; manager of the resource
  `blackouts`       everyone                              admin; manager of the resource
  `bookings`        owner; manager of resource; admin     through the API only (service role)
  `notifications`   recipient only                        recipient may update `read_at` only
  `audit_log`       admin                                 through the API only (service role)

Public availability (FR-30) is exposed through a database view or API endpoint
that returns only `resource_id`, `start_time`, and `end_time`, never `user_id`
or `purpose`.

### 5.5 Data and Privacy Considerations

-   Passwords are handled by Supabase Auth and are never stored by the application.
-   Public pages and public API responses must not expose any user identifier, email, or booking purpose.
-   Uploaded photos are stored in a Supabase Storage bucket (`resource-images`), never as database blobs.
-   Data retention and account deletion behavior are listed as an open decision (OD-08).

------------------------------------------------------------------------

## 6. User Interface and Navigation

The application shall use a responsive layout, a top navigation bar on desktop,
and a collapsible menu on mobile.

### 6.1 Public Pages

1.  **Home page** --- project introduction, search bar, featured categories, link to the catalogue and to sign in.
2.  **Resource catalogue** --- resource cards (photo, name, category, location, capacity), search bar, filters (category, minimum capacity, date and time range), pagination.
3.  **Resource details** --- photos, description, rules, opening hours, weekly availability calendar, and a "Book" button that asks guests to sign in.
4.  **Sign in / Register** --- forms with inline validation and clear error messages.

### 6.2 Member Pages

5.  **Booking form** --- choose date, start, and end on a slot grid that disables busy and closed slots; purpose and attendees; live validation of the rules in FR-23.
6.  **My bookings** --- tabs for upcoming, past, and cancelled; actions to cancel, edit purpose, and check in.
7.  **Notifications** --- bell icon with unread counter in the navigation bar and a full list page.
8.  **Profile** --- display name, password change.
9.  **Member dashboard** --- upcoming bookings, pending requests, recent notifications.

### 6.3 Manager Pages

10. **Manager dashboard** --- pending requests with approve/reject actions and today's schedule.
11. **Manage resource** --- edit details, rules, photos, opening hours, blackouts for assigned resources.
12. **Resource schedule** --- day and week calendar of bookings for a resource.

### 6.4 Administrator Pages

13. **Admin dashboard** --- statistics (FR-48).
14. **Users** --- search, role change, suspend/reactivate.
15. **Resources and categories** --- create, deactivate, assign managers.
16. **Audit log** --- filterable table.

### 6.5 UI Rules

-   Every page shall have loading, empty, and error states.
-   Times shall be shown in the campus time zone with the zone name visible on the booking form.
-   Destructive actions (cancel, reject, suspend) shall ask for confirmation.

------------------------------------------------------------------------

## 7. Non-Functional Requirements

-   **NFR-01 --- Responsive design:** Core workflows shall work on common desktop, tablet, and mobile screen sizes.
-   **NFR-02 --- Usability:** Forms shall provide clear labels, validation messages, and understandable error states.
-   **NFR-03 --- Performance:** Catalogue and availability requests should answer in under 500 ms (95th percentile) with up to 200 resources and 20,000 bookings, once the service is awake.
-   **NFR-04 --- Security:** The system shall use secure authentication, server-side authorization, input validation, and safe file handling.
-   **NFR-05 --- Privacy:** Booking details and account information shall not be exposed to unauthorized users.
-   **NFR-06 --- Accessibility:** The interface should follow WCAG 2.2 AA principles where practical: keyboard navigation, labels, contrast, alternative text.
-   **NFR-07 --- Reliability:** The application shall handle failed requests and cold starts gracefully, showing a "waking up the server" message when the first call is slow.
-   **NFR-08 --- Maintainability:** Code shall be organized in clear modules with documented interfaces, strict TypeScript, and consistent naming.
-   **NFR-09 --- Testability:** Core business rules and API behavior shall be covered by automated tests.
-   **NFR-10 --- Compatibility:** The application shall support current major versions of Chrome, Firefox, Safari, and Edge.
-   **NFR-11 --- Data integrity:** Relationships, state transitions, and the no-overlap rule shall be enforced by the database as well as by the backend.
-   **NFR-12 --- Auditability:** Approval decisions, forced cancellations, and administrative changes shall have traceable records.
-   **NFR-13 --- Concurrency:** Two simultaneous requests for the same slot shall result in exactly one success and one HTTP 409.
-   **NFR-14 --- Cost:** The project shall run on the free plans of Render and Supabase.

------------------------------------------------------------------------

## 8. Technology Stack

  ----------------------------------------------------------------------------
  Layer                  Technology                 Purpose
  ---------------------- -------------------------- --------------------------
  Frontend               React 18 + TypeScript,     Responsive single-page
                         Vite                       application

  Frontend routing       React Router               Page navigation

  Server state           TanStack Query             Data fetching and caching

  Styling                Tailwind CSS               Consistent responsive UI

  Forms and validation   React Hook Form + Zod      Typed form validation

  Backend                Node.js 20 + Express +     REST API and business logic
                         TypeScript

  Validation             Zod                        Request validation shared
                                                    in spirit with the frontend

  Date handling          date-fns + date-fns-tz     Time zone safe calculations

  Database               Supabase PostgreSQL        Relational data, exclusion
                                                    constraint, RLS, `pg_cron`

  Authentication         Supabase Auth              Email/password (+ optional
                                                    GitHub OAuth), JWT

  File storage           Supabase Storage           Resource photos

  Real-time              Supabase Realtime          Live notifications

  Database access        `@supabase/supabase-js`    Queries from the backend
                         (service role on server)   and from the browser (anon
                         and `pg` for raw SQL       key + user JWT for
                         functions                  Realtime only)

  Unit/API tests         Vitest + Supertest         Business rules and API

  End-to-end tests       Playwright                 Critical user journeys

  Version control        Git and GitHub             Source control

  CI                     GitHub Actions             Lint, type-check, tests

  Frontend deployment    Render Static Site         Hosts the React build

  Backend deployment     Render Web Service         Hosts the Express API
  ----------------------------------------------------------------------------

### 8.1 Hosting Rules

-   Only Render and Supabase may be used for hosting and data.
-   Render Cron Jobs are not used (they are not free). Scheduled work runs with Supabase `pg_cron`.
-   The Render free web service sleeps after inactivity. The API shall expose `GET /health` so the frontend can detect a cold start.
-   A free Supabase project is paused after a period of inactivity. This shall be documented in the README.

### 8.2 Alternatives Considered

-   **Frontend calling Supabase directly with RLS only:** simpler, but business rules (opening hours, limits, state transitions) would be spread between SQL and the browser. Rejected because the course evaluates backend design.
-   **Prisma ORM:** possible, but the exclusion constraint, RLS, and `pg_cron` are written in SQL anyway. The project uses SQL migrations as the source of truth.

------------------------------------------------------------------------

## 9. Authentication and Security Design

### 9.1 Authentication Flow

-   The browser signs up and signs in with Supabase Auth (`signUp`, `signInWithPassword`) using the public anon key.
-   Supabase returns a JWT access token. The frontend sends it to the API as `Authorization: Bearer <token>`.
-   The API verifies the token with `supabase.auth.getUser(token)` on every protected request, then loads the user's `profiles` row to obtain `role` and `account_status`.
-   A database trigger on `auth.users` inserts the matching `profiles` row with the role `member`.
-   Email confirmation is disabled in the Supabase project settings (**Confirmed**, see section 3).

### 9.2 Authorization Rules

-   Role and ownership checks shall be performed in the API for every protected operation. Hiding a button in the frontend is not sufficient security.
-   A middleware chain shall be used: `authenticate` then `requireActive` then `requireRole(...)` then `requireResourceManager(resourceId)` where needed.
-   The service role key shall exist only in the backend environment and never in the frontend bundle.

### 9.3 First Administrator

The first administrator is created by a bootstrap rule: after registration, an
operator runs a documented SQL statement in the Supabase SQL editor to set
`profiles.role = 'admin'` for a given email. The README shall contain this
statement. Subsequent role changes are made by administrators in the UI.

### 9.4 Security Controls

-   Use HTTPS (provided by Render and Supabase).
-   Validate all request bodies, query strings, and path parameters with Zod.
-   Use parameterized queries only; never concatenate user input into SQL.
-   Configure CORS to allow only the frontend origin from the environment variable `FRONTEND_ORIGIN`.
-   Add `helmet` and rate limiting (`express-rate-limit`) on all routes, with stricter limits on booking creation.
-   Restrict uploads to JPEG, PNG, and WebP, at most 3 files and 5 MB each; check the real MIME type, not only the extension.
-   Never return stack traces to clients; return a consistent error body (section 10.2).
-   Never log tokens, passwords, or the service role key.
-   Store all secrets in Render environment variables. Never commit them.
-   Add the Render frontend URL to Supabase **Authentication > URL Configuration** (site URL and redirect URLs).

------------------------------------------------------------------------

## 10. REST API

Base path: `/api/v1`. Format: JSON. Authentication: `Authorization: Bearer <jwt>`.
Roles in the table: **G** guest, **M** member, **R** manager of the resource,
**A** administrator.

### 10.1 Endpoints

  Method   Path                                   Access   Description
  -------- -------------------------------------- -------- -----------------------------------------
  GET      `/health`                              G        Liveness check (no `/api/v1` prefix)
  GET      `/me`                                  M        Current profile and role
  PATCH    `/me`                                  M        Update display name
  GET      `/categories`                          G        List categories
  POST     `/categories`                          A        Create category
  PATCH    `/categories/:id`                      A        Rename category
  DELETE   `/categories/:id`                      A        Delete category (409 if in use)
  GET      `/resources`                           G        List/search/filter active resources
  GET      `/resources/:id`                       G        Resource details with hours and rules
  POST     `/resources`                           A        Create resource
  PATCH    `/resources/:id`                       R, A     Update resource and rules
  POST     `/resources/:id/deactivate`            A        Deactivate resource
  POST     `/resources/:id/images`                R, A     Upload a photo (multipart)
  DELETE   `/resources/:id/images/:imageId`       R, A     Remove a photo
  PUT      `/resources/:id/opening-hours`         R, A     Replace weekly opening hours
  GET      `/resources/:id/blackouts`             G        List blackout periods
  POST     `/resources/:id/blackouts`             R, A     Create blackout (`?confirm=true` to cancel conflicts)
  DELETE   `/resources/:id/blackouts/:blackoutId` R, A     Remove blackout
  PUT      `/resources/:id/managers/:userId`      A        Assign manager
  DELETE   `/resources/:id/managers/:userId`      A        Remove manager
  GET      `/resources/:id/availability`          G        Busy periods for `from`, `to` (no identities)
  POST     `/bookings`                            M        Create booking
  GET      `/bookings`                            M        My bookings (`status`, `from`, `to`)
  GET      `/bookings/:id`                        M, R, A  Booking details (owner, manager, admin)
  PATCH    `/bookings/:id`                        M        Edit purpose and attendees
  POST     `/bookings/:id/cancel`                 M, R, A  Cancel (reason required for R and A)
  POST     `/bookings/:id/check-in`               M        Check in
  GET      `/manager/bookings`                    R, A     Bookings on managed resources (`status`, `resourceId`)
  POST     `/bookings/:id/approve`                R, A     Approve pending booking
  POST     `/bookings/:id/reject`                 R, A     Reject pending booking (reason required)
  GET      `/notifications`                       M        List my notifications
  POST     `/notifications/:id/read`              M        Mark one as read
  POST     `/notifications/read-all`              M        Mark all as read
  GET      `/admin/users`                         A        List and search users
  PATCH    `/admin/users/:id/role`                A        Change role
  POST     `/admin/users/:id/suspend`             A        Suspend (reason required)
  POST     `/admin/users/:id/reactivate`          A        Reactivate
  GET      `/admin/stats`                         A        Statistics for a period
  GET      `/admin/audit-log`                     A        Filterable audit log

### 10.2 Conventions

-   **Success:** 200 (read/update), 201 (create), 204 (no content).
-   **Error body:** `{ "error": { "code": "BOOKING_OVERLAP", "message": "Human readable text", "details": [] } }`.
-   **Status codes:** 400 validation, 401 not authenticated, 403 forbidden or suspended, 404 not found, 409 conflict (overlap, category in use, invalid state transition), 413/415 upload problems, 429 rate limit.
-   **Error codes** (stable strings): `VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `ACCOUNT_SUSPENDED`, `NOT_FOUND`, `BOOKING_OVERLAP`, `OUTSIDE_OPENING_HOURS`, `BLACKOUT_PERIOD`, `INVALID_DURATION`, `NOT_ON_SLOT_GRID`, `TOO_FAR_IN_ADVANCE`, `PAST_START`, `CAPACITY_EXCEEDED`, `BOOKING_LIMIT_REACHED`, `INVALID_TRANSITION`, `CATEGORY_IN_USE`.
-   **Overlap handling:** the API shall insert the booking and translate PostgreSQL error `23P01` (exclusion violation) to HTTP 409 `BOOKING_OVERLAP`. It shall not rely on a prior "check then insert" query.
-   **Pagination:** list endpoints accept `page` (default 1) and `pageSize` (default 20, max 100) and return `{ "items": [], "page": 1, "pageSize": 20, "total": 0 }`.
-   **Dates:** ISO 8601 strings in UTC (for example `2026-12-15T14:00:00Z`).

### 10.3 Example Request and Response

`POST /api/v1/bookings`

```json
{
  "resourceId": "5f0c3c1e-8a7e-4f0e-9d3b-0b6a2f6f4a11",
  "startTime": "2026-12-15T14:00:00Z",
  "endTime": "2026-12-15T15:30:00Z",
  "purpose": "Group project meeting",
  "attendees": 4
}
```

Response `201`:

```json
{
  "id": "b1d0a2c4-3e5f-4a6b-8c7d-9e0f1a2b3c4d",
  "resourceId": "5f0c3c1e-8a7e-4f0e-9d3b-0b6a2f6f4a11",
  "startTime": "2026-12-15T14:00:00Z",
  "endTime": "2026-12-15T15:30:00Z",
  "purpose": "Group project meeting",
  "attendees": 4,
  "status": "confirmed"
}
```

### 10.4 Scheduled Jobs (Supabase `pg_cron`)

SQL functions in `supabase/migrations/` scheduled every minute:

  Function                  Effect
  ------------------------- --------------------------------------------------------
  `expire_pending()`        `pending` with `start_time <= now()` becomes `expired`; notify owner
  `mark_no_shows()`         `confirmed`, no check-in, `start_time + grace <= now()` becomes `no_show`; notify owner
  `complete_bookings()`     `confirmed` with check-in and `end_time <= now()` becomes `completed`
  `send_reminders()`        notify owners of `confirmed` bookings starting in 30 minutes (once per booking)

The grace period is read from a one-row `app_settings` table so that it can be
changed without redeploying. Each function shall be idempotent.

------------------------------------------------------------------------

## 11. Testing Strategy

### 11.1 Unit Tests (Vitest)

Test isolated business logic:
-   Booking validation (FR-23): each rejection reason has its own test.
-   Slot-grid alignment and duration rules.
-   Opening-hours and time zone calculation, including a daylight saving change.
-   Booking state transition table (section 4.5.1), including invalid transitions.
-   Permission helpers for role and ownership.
-   Availability computation from hours, blackouts, and bookings.

### 11.2 Integration Tests (Vitest + Supertest, against a Supabase test project or local Supabase CLI)

-   Registration, sign in, and `/me`.
-   Resource CRUD with role checks.
-   Booking creation with `auto` and `manual` resources.
-   **Concurrency:** 10 parallel requests for the same slot produce exactly one 201 and nine 409 (NFR-13).
-   Approve, reject, cancel, check-in flows and notification creation.
-   Row Level Security: a member cannot read another member's booking or notifications.
-   Public availability never contains `user_id` or `purpose`.
-   Scheduled functions: expiry, no-show, completion, reminders.

### 11.3 End-to-End Tests (Playwright)

-   Guest browses, searches, filters, and opens a resource.
-   Member registers, books an `auto` resource, sees it in "My bookings", cancels it.
-   Member books a `manual` resource; manager approves; member receives a live notification.
-   Two browsers try to book the same slot; only one succeeds.
-   Administrator creates a resource, assigns a manager, and suspends a user.

### 11.4 Manual Testing

-   Responsive layout on desktop and mobile.
-   Browser compatibility.
-   Invalid forms and oversized or unsupported images.
-   Unauthorized access attempts (direct API calls with another user's token).
-   Cold start behavior on Render free tier.

------------------------------------------------------------------------

## 12. Deployment and Operations

### 12.1 Environments

-   **Development:** local frontend (`npm run dev`), local API, and either the Supabase CLI local stack or a dedicated Supabase development project.
-   **Production/demo:** Render (static site + web service) and a Supabase project, used for the final presentation.

### 12.2 Environment Variables

  Variable                         Where        Description
  -------------------------------- ------------ --------------------------------------
  `SUPABASE_URL`                   API, web     Project URL (`https://xxxx.supabase.co`)
  `SUPABASE_ANON_KEY`              API, web     Public anon key
  `SUPABASE_SERVICE_ROLE_KEY`      API only     Service role key (secret)
  `FRONTEND_ORIGIN`                API          Exact frontend URL for CORS
  `CAMPUS_TIMEZONE`                API          IANA zone, for example `Asia/Tokyo`
  `MAX_ACTIVE_BOOKINGS_PER_USER`   API          Default `5`
  `CHECKIN_GRACE_MINUTES`          API, DB      Default `15`
  `PORT`                           API          Provided by Render
  `VITE_API_URL`                   web (build)  Base URL of the API
  `VITE_SUPABASE_URL`              web (build)  Same as `SUPABASE_URL`
  `VITE_SUPABASE_ANON_KEY`         web (build)  Same as `SUPABASE_ANON_KEY`

A `.env.example` file listing these names without values shall be committed.

### 12.3 Deployment Plan

1.  Create the GitHub repository with the layout of section 18.2.
2.  Create the Supabase project; disable email confirmation; enable the `btree_gist` and `pg_cron` extensions.
3.  Apply migrations with the Supabase CLI (`supabase db push`).
4.  Create the Storage bucket `resource-images` with its policies.
5.  Create the Render Web Service for `apps/api` (build `npm ci && npm run build`, start `npm start`, health check path `/health`).
6.  Create the Render Static Site for `apps/web` (build `npm ci && npm run build`, publish directory `dist`, rewrite rule `/*` to `/index.html`).
7.  Set environment variables on both Render services.
8.  Add the Render frontend URL to Supabase URL configuration.
9.  Promote the first administrator (section 9.3).
10. Seed categories and a few sample resources, then run smoke tests against the deployed URLs.

A `render.yaml` Blueprint shall describe both Render services.

### 12.4 Operational Considerations

-   Document the cold start delay and Supabase pause behavior in the README.
-   Logs shall avoid passwords, tokens, and personal data.
-   A GitHub Actions workflow shall run lint, type-check, and tests on every push and pull request.

------------------------------------------------------------------------

## 13. MVP Scope and Future Enhancements

### 13.1 Essential MVP

-   Guest browsing, search, and filtering of resources.
-   Registration, sign in, and sign out with Supabase Auth.
-   Resource management with opening hours, blackouts, rules, and photos.
-   Booking creation with all validation rules and database-enforced no-overlap.
-   Auto and manual approval modes.
-   Cancel, check-in, expiry, no-show, and completion lifecycle.
-   Real-time in-app notifications.
-   Manager and administrator dashboards, user management, and audit log.
-   Responsive layout.
-   Automated tests and deployment on Render and Supabase.

### 13.2 Optional Future Enhancements

-   Recurring bookings and waiting lists.
-   Email notifications once a sending domain is available.
-   iCal export and calendar synchronization.
-   Resource usage reports and CSV export.
-   QR code check-in.
-   Multi-campus support.
-   Interface translations (for example French and Japanese).

------------------------------------------------------------------------

## 14. Acceptance Criteria

The MVP will be considered acceptable when the following are demonstrated:

1.  A guest can browse, search, and filter resources without an account.
2.  A visitor can register with an email and password and is immediately a member.
3.  A guest cannot create a booking; the API returns 401.
4.  A member can book a free slot on an `auto` resource and the booking is `confirmed`.
5.  A booking on a `manual` resource is `pending` until a manager approves or rejects it.
6.  A booking that overlaps an existing `pending` or `confirmed` booking is rejected with 409 `BOOKING_OVERLAP`.
7.  Ten simultaneous requests for the same slot result in exactly one success.
8.  A booking outside opening hours, inside a blackout, off the slot grid, too long, too short, too far ahead, or in the past is rejected with the specific error code.
9.  A member cannot read, edit, or cancel another member's booking.
10. A member can cancel their own future booking and the slot becomes bookable again immediately.
11. A manager can approve or reject requests only for resources they manage.
12. A pending request not decided by its start time becomes `expired`.
13. A confirmed booking without check-in becomes `no_show` after the grace period.
14. A checked-in booking becomes `completed` after its end time.
15. Notifications appear in real time for the events of FR-40.
16. Public availability responses never contain user identity or booking purpose.
17. An administrator can create a resource, assign a manager, change a role, and suspend a user.
18. Suspending a user cancels their future bookings.
19. Important actions appear in the audit log.
20. Core pages and workflows are usable on desktop and mobile.
21. Automated tests cover the booking rules, state transitions, permissions, and the concurrency case.
22. The application is deployed on Render and Supabase with no custom domain, and the main user journeys work on the deployed URLs.

------------------------------------------------------------------------

## 15. Assumptions and Open Decisions

  ID       Topic                     Current assumption or proposal                                    Status
  -------- ------------------------- ----------------------------------------------------------------- ------------------
  OD-01    Membership verification   No verification; any registered user is a member                  Assumption
  OD-02    Authentication provider   Supabase Auth, email/password, confirmation disabled              Confirmed
  OD-03    First administrator       Promoted by a documented SQL statement                            Proposed
  OD-04    Scheduled jobs            Supabase `pg_cron` every minute                                   Proposed
  OD-05    Booking limits            Max 5 active bookings per user; configurable                      Proposed
  OD-06    Check-in grace period     15 minutes; configurable in `app_settings`                        Proposed
  OD-07    Cancellation policy       Members may cancel any time before start; no penalty              Assumption
  OD-08    Data retention            Bookings kept indefinitely; account deletion anonymizes the user  Open
  OD-09    Resource photos           3 per resource, 5 MB each, JPEG/PNG/WebP                          Proposed
  OD-10    Time zone                 One campus time zone via `CAMPUS_TIMEZONE`                        Proposed
  OD-11    Resource capacity model   One booking occupies the whole resource; `capacity` limits only attendees  Assumption
  OD-12    Edit booking time         Not allowed; cancel and rebook                                    Proposed
  OD-13    Optional OAuth            GitHub sign-in may be added later                                 Open
  OD-14    Performance targets       NFR-03 values are estimates for an academic project               Open

### 15.1 Important Clarifications

-   **No email:** The default Supabase email service is rate-limited and meant for development, and a custom sender requires a verified domain. The design therefore uses no email at all.
-   **No domain:** Render and Supabase provide HTTPS URLs by default. Nothing in this project requires DNS or certificate management.
-   **Single source of truth for conflicts:** The exclusion constraint is authoritative. Application checks exist only to give better error messages.
-   **Free tier behavior:** The first request after inactivity can take several seconds; this is expected and handled in the UI.

------------------------------------------------------------------------

## 16. Proposed Development Milestones

  Phase   Deliverable
  ------- ----------------------------------------------------------------------
  P01     Requirements specification and approval
  P02     UI wireframes and navigation design
  P03     Database migrations (schema, constraints, RLS) and API contract
  P04     Repository setup, CI, authentication, and role middleware
  P05     Resources, categories, opening hours, blackouts, photos, catalogue UI
  P06     Booking creation, validation, availability, and My bookings UI
  P07     Approval flow, check-in, scheduled jobs, and notifications
  P08     Administration, audit log, dashboards, and statistics
  P09     Testing, security review, accessibility pass, and bug fixing
  P10     Deployment on Render and Supabase and final documentation

Each phase should be reviewed before moving to the next where appropriate.

------------------------------------------------------------------------

## 17. Approval Checklist

Before implementation, the project owner should review and confirm:

-   [ ] Project purpose and scope are correct.
-   [ ] User roles and permissions are correct.
-   [ ] Functional requirements cover the intended MVP.
-   [ ] Booking rules and state transitions are correct.
-   [ ] Data model and constraints cover the necessary information.
-   [ ] UI pages and navigation are sufficient.
-   [ ] Security and privacy requirements are acceptable.
-   [ ] Render and Supabase only, with no domain and no email, is acceptable.
-   [ ] Deployment approach is acceptable.
-   [ ] Open decisions have been resolved or explicitly accepted as assumptions.

### Approval Status

**Current status: DRAFT --- NOT APPROVED**

No code, database, API, or application implementation should begin until the
project owner explicitly approves this specification.

------------------------------------------------------------------------

## 18. Implementation Guide for GitHub Copilot

This section tells a code generator how to turn this specification into a
project. It is normative once the specification is approved.

### 18.1 Generation Rules

1.  Use **TypeScript with `strict: true`** in both applications. No `any` unless justified in a comment.
2.  Reference requirement IDs in code comments and test names (for example `// FR-23`).
3.  Implement the database first: write `supabase/migrations/0001_schema.sql` from section 5.2, then `0002_rls.sql` from section 5.4, then `0003_jobs.sql` from section 10.4.
4.  Put business rules in pure, testable functions under `apps/api/src/domain/`. Route handlers only parse input, call a service, and format the response.
5.  Validate every request with a Zod schema defined next to its route.
6.  Never check overlap by a prior query only. Insert, catch PostgreSQL error code `23P01`, return 409 `BOOKING_OVERLAP`.
7.  Use the error codes of section 10.2 exactly as written.
8.  Convert times with `date-fns-tz` using `CAMPUS_TIMEZONE`; store and transmit UTC.
9.  Never import the service role key in `apps/web`.
10. Do not add libraries for email, payments, or other hosting providers.
11. Every endpoint of section 10.1 must have at least one Supertest test.
12. Keep functions small and name files by feature (`bookings.routes.ts`, `bookings.service.ts`, `bookings.schema.ts`).

### 18.2 Target Repository Layout

```text
.
├── render.yaml
├── README.md
├── .env.example
├── .github/
│   ├── copilot-instructions.md
│   └── workflows/ci.yml
├── supabase/
│   ├── config.toml
│   ├── seed.sql
│   └── migrations/
│       ├── 0001_schema.sql
│       ├── 0002_rls.sql
│       └── 0003_jobs.sql
├── apps/
│   ├── api/
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── server.ts
│   │       ├── app.ts
│   │       ├── config/env.ts
│   │       ├── lib/supabase.ts
│   │       ├── middleware/        (authenticate, requireActive, requireRole, errorHandler)
│   │       ├── domain/            (bookingRules, availability, transitions, permissions)
│   │       ├── routes/            (auth/me, categories, resources, bookings, notifications, admin)
│   │       ├── services/
│   │       └── tests/
│   └── web/
│       ├── package.json
│       ├── vite.config.ts
│       └── src/
│           ├── main.tsx
│           ├── routes/
│           ├── pages/
│           ├── components/
│           ├── features/          (auth, resources, bookings, notifications, admin)
│           ├── lib/               (apiClient, supabaseClient, time)
│           └── tests/
└── e2e/                           (Playwright tests)
```

### 18.3 Content for `.github/copilot-instructions.md`

The generated repository shall contain this file with at least the following
guidance:

```markdown
# Copilot instructions

- The source of truth is s26133_specifications.md. Follow its requirement IDs.
- Stack: React 18 + Vite + TypeScript + Tailwind (apps/web); Express + TypeScript (apps/api); Supabase (PostgreSQL, Auth, Storage, Realtime). Hosting: Render only.
- Do not add email, payment, or non-Render/Supabase services. No custom domain.
- Overlap protection is the PostgreSQL exclusion constraint `bookings_no_overlap`. Map error 23P01 to HTTP 409 BOOKING_OVERLAP.
- All timestamps are UTC (timestamptz). Evaluate opening hours in CAMPUS_TIMEZONE.
- Enforce authorization in the API on every protected route; never rely on the frontend.
- The service role key must only be used in apps/api.
- Validate inputs with Zod. Return errors as { error: { code, message, details } }.
- Write Vitest tests for every business rule and Supertest tests for every endpoint.
```

### 18.4 Build Order

1.  Repository, tooling, CI, and `.env.example`.
2.  Migrations and seed data (categories, sample resources, opening hours).
3.  API skeleton: config, error handler, `/health`, authentication middleware, `/me`.
4.  Domain functions with unit tests: booking rules, availability, transitions.
5.  Catalogue and resource management endpoints.
6.  Booking endpoints, including the concurrency test.
7.  Approval, check-in, and notification endpoints; scheduled job functions.
8.  Admin endpoints.
9.  Frontend: layout, auth, catalogue, resource page, booking form, My bookings.
10. Frontend: notifications with Realtime, manager pages, admin pages.
11. End-to-end tests, accessibility pass, `render.yaml`, README, deployment.

### 18.5 Definition of Done for Each Feature

-   The behavior matches the referenced requirement IDs.
-   Input validation, authorization, and error codes are implemented.
-   Unit and integration tests pass in CI.
-   The UI has loading, empty, and error states and works at mobile width.
-   No secret or personal data appears in the repository or logs.

**End of specification.**
