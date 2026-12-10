-- 0002_rls.sql
-- Row Level Security (spec section 5.4), public availability (FR-30),
-- storage bucket (section 5.5) and Realtime publication (FR-39).
--
-- The API uses the service role, which bypasses RLS. These policies protect
-- the data from direct access with the public anon key and a user JWT.

-- ---------------------------------------------------------------------------
-- Helper functions (security definer so policies do not recurse)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and role = 'admin' and account_status = 'active'
  );
$$;

create or replace function public.is_manager_of(p_resource uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from resource_managers rm
    join profiles p on p.id = rm.user_id
    where rm.resource_id = p_resource
      and rm.user_id = auth.uid()
      and p.account_status = 'active'
  );
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and role in ('manager', 'admin') and account_status = 'active'
  );
$$;

-- ---------------------------------------------------------------------------
-- Enable RLS on every public table
-- ---------------------------------------------------------------------------
alter table profiles          enable row level security;
alter table categories        enable row level security;
alter table resources         enable row level security;
alter table resource_images   enable row level security;
alter table resource_managers enable row level security;
alter table opening_hours     enable row level security;
alter table blackouts         enable row level security;
alter table bookings          enable row level security;
alter table notifications     enable row level security;
alter table audit_log         enable row level security;
alter table app_settings      enable row level security;

-- profiles: own row; admins all. Write: own display_name only.
create policy profiles_select on profiles for select
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on profiles for update
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on profiles from anon, authenticated;
grant update (display_name) on profiles to authenticated;
revoke insert, delete on profiles from anon, authenticated;

-- categories: everyone reads; admin writes.
create policy categories_select on categories for select using (true);
create policy categories_admin_write on categories for all
  using (public.is_admin()) with check (public.is_admin());

-- resources: everyone reads active rows (staff read all); admin writes,
-- managers update the resources assigned to them.
create policy resources_select on resources for select
  using (is_active or public.is_staff());
create policy resources_admin_write on resources for all
  using (public.is_admin()) with check (public.is_admin());
create policy resources_manager_update on resources for update
  using (public.is_manager_of(id)) with check (public.is_manager_of(id));

-- resource_images: everyone reads; admin or manager of the resource writes.
create policy resource_images_select on resource_images for select using (true);
create policy resource_images_write on resource_images for all
  using (public.is_admin() or public.is_manager_of(resource_id))
  with check (public.is_admin() or public.is_manager_of(resource_id));

-- resource_managers: managers see their own assignments; admin all.
create policy resource_managers_select on resource_managers for select
  using (user_id = auth.uid() or public.is_admin());
create policy resource_managers_admin_write on resource_managers for all
  using (public.is_admin()) with check (public.is_admin());

-- opening_hours: everyone reads; admin or manager of the resource writes.
create policy opening_hours_select on opening_hours for select using (true);
create policy opening_hours_write on opening_hours for all
  using (public.is_admin() or public.is_manager_of(resource_id))
  with check (public.is_admin() or public.is_manager_of(resource_id));

-- blackouts: everyone reads; admin or manager of the resource writes.
create policy blackouts_select on blackouts for select using (true);
create policy blackouts_write on blackouts for all
  using (public.is_admin() or public.is_manager_of(resource_id))
  with check (public.is_admin() or public.is_manager_of(resource_id));

-- bookings: owner, manager of the resource, admin. Writes through the API only.
create policy bookings_select on bookings for select
  using (user_id = auth.uid() or public.is_manager_of(resource_id) or public.is_admin());
revoke insert, update, delete on bookings from anon, authenticated;

-- notifications: recipient only; recipient may update read_at only.
create policy notifications_select on notifications for select
  using (recipient_id = auth.uid());
create policy notifications_update_read on notifications for update
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
revoke insert, update, delete on notifications from anon, authenticated;
grant update (read_at) on notifications to authenticated;

-- audit_log: admin reads. Writes through the API only.
create policy audit_log_select on audit_log for select using (public.is_admin());
revoke insert, update, delete on audit_log from anon, authenticated;

-- app_settings: everyone reads. Writes through SQL editor or service role.
create policy app_settings_select on app_settings for select using (true);
revoke insert, update, delete on app_settings from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Public availability (FR-30): busy periods without identity or purpose.
-- ---------------------------------------------------------------------------
create or replace function public.public_busy_periods(
  p_resource uuid,
  p_from timestamptz,
  p_to timestamptz
) returns table (start_time timestamptz, end_time timestamptz)
language sql stable security definer set search_path = public as $$
  select b.start_time, b.end_time
  from bookings b
  join resources r on r.id = b.resource_id
  where b.resource_id = p_resource
    and r.is_active
    and b.status in ('pending', 'confirmed')
    and b.start_time < p_to
    and b.end_time > p_from
  order by b.start_time;
$$;

revoke all on function public.public_busy_periods(uuid, timestamptz, timestamptz) from public;
grant execute on function public.public_busy_periods(uuid, timestamptz, timestamptz)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Storage bucket for resource photos (FR-18): public read, API writes.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resource-images', 'resource-images', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- Realtime: stream notification inserts to their recipient (RLS applies).
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;
