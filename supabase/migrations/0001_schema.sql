-- 0001_schema.sql
-- Schema, constraints and triggers (spec section 5.2).
-- The constraints shown in the specification are reproduced verbatim.

create extension if not exists btree_gist with schema extensions;
create extension if not exists pgcrypto with schema extensions;

set search_path = public, extensions;

create type user_role      as enum ('member', 'manager', 'admin');
create type account_status as enum ('active', 'suspended');
create type approval_mode  as enum ('auto', 'manual');
create type booking_status as enum
  ('pending','confirmed','rejected','cancelled','expired','completed','no_show');

-- ---------------------------------------------------------------------------
-- Profiles (one row per Supabase Auth user)
-- ---------------------------------------------------------------------------
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 60),
  -- Copied from auth.users so administrators can search users (FR-43).
  -- Never returned by public endpoints (section 5.5).
  email text not null default '',
  role user_role not null default 'member',
  account_status account_status not null default 'active',
  suspension_reason text,
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  created_at timestamptz not null default now()
);

create index profiles_display_name_idx on profiles (lower(display_name));
create index profiles_email_idx on profiles (lower(email));

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------
create table categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 60)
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

create index resources_category_idx on resources (category_id);
create index resources_active_name_idx on resources (is_active, name);

create table resource_images (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references resources(id) on delete cascade,
  storage_path text not null unique,
  position smallint not null default 0 check (position between 0 and 2),
  created_at timestamptz not null default now()
);

create index resource_images_resource_idx on resource_images (resource_id, position);

create table resource_managers (
  resource_id uuid not null references resources(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (resource_id, user_id)
);

create index resource_managers_user_idx on resource_managers (user_id);

create table opening_hours (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references resources(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  opens_at time not null,
  closes_at time not null,
  check (closes_at > opens_at)
);

create index opening_hours_resource_idx on opening_hours (resource_id, weekday);

create table blackouts (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references resources(id) on delete cascade,
  start_time timestamptz not null,
  end_time timestamptz not null,
  reason text not null,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);

create index blackouts_resource_idx on blackouts (resource_id, start_time);

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------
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
  reminder_sent_at timestamptz,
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

-- ---------------------------------------------------------------------------
-- Notifications (FR-39 .. FR-42)
-- ---------------------------------------------------------------------------
create table notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references profiles(id) on delete cascade,
  type text not null check (type in (
    'booking_confirmed',
    'booking_pending_approval',
    'booking_approved',
    'booking_rejected',
    'booking_cancelled',
    'booking_expired',
    'booking_no_show',
    'booking_reminder'
  )),
  title text not null,
  body text not null default '',
  booking_id uuid references bookings(id) on delete cascade,
  resource_id uuid references resources(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_recipient_idx on notifications (recipient_id, created_at desc);
create index notifications_unread_idx on notifications (recipient_id) where read_at is null;

-- ---------------------------------------------------------------------------
-- Audit log (FR-44, FR-45)
-- ---------------------------------------------------------------------------
create table audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references profiles(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id uuid,
  reason text,
  created_at timestamptz not null default now()
);

create index audit_log_created_idx on audit_log (created_at desc);
create index audit_log_action_idx on audit_log (action, created_at desc);

-- ---------------------------------------------------------------------------
-- Settings read by scheduled jobs (section 10.4)
-- ---------------------------------------------------------------------------
create table app_settings (
  id boolean primary key default true check (id),
  checkin_grace_minutes int not null default 15 check (checkin_grace_minutes between 0 and 120),
  reminder_minutes int not null default 30 check (reminder_minutes between 5 and 240)
);

insert into app_settings (id) values (true) on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger resources_updated_at before update on resources
  for each row execute function set_updated_at();
create trigger bookings_updated_at before update on bookings
  for each row execute function set_updated_at();

-- Section 9.1: every new auth user gets a member profile.
create or replace function handle_new_user() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    split_part(coalesce(new.email, ''), '@', 1)
  );
  if char_length(v_name) < 2 then
    v_name := 'Member';
  end if;
  insert into public.profiles (id, display_name, email, role, account_status)
  values (new.id, left(v_name, 60), coalesce(new.email, ''), 'member', 'active')
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

create or replace function handle_user_email_change() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function handle_user_email_change();
