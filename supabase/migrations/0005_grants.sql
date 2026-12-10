-- 0005_grants.sql
-- Table privileges for the Supabase API roles.
--
-- Newer Supabase projects no longer grant table privileges to anon,
-- authenticated and service_role by default, so they are granted explicitly
-- here. Row Level Security (0002_rls.sql) still decides which rows each role
-- sees; these grants only decide which statements may be attempted.
-- Safe to run on older projects too: granting an existing privilege is a no-op,
-- and the narrower grants and revokes of 0002 are kept.

-- The API (service role) bypasses RLS and needs full access.
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;

-- Guests browse the catalogue (FR-08 .. FR-12). Busy periods come from
-- public_busy_periods(), never from the bookings table.
grant select on categories, resources, resource_images, opening_hours, blackouts, app_settings to anon;

-- Signed-in users read what RLS lets them see (own profile, own bookings,
-- own notifications for Realtime, managed resources, audit log for admins).
grant select on all tables in schema public to authenticated;

-- Catalogue writes are allowed by RLS for admins and resource managers only.
grant insert, update, delete on categories, resources, resource_images, resource_managers,
  opening_hours, blackouts to authenticated;

-- Column-level writes from 0002 stay as they are:
--   profiles: update (display_name); notifications: update (read_at).
-- bookings, audit_log and app_settings stay read-only for clients.
