-- 0004_api_functions.sql
-- Multi-step operations that must be atomic. They are called by the API with
-- the service role key only (never exposed to anon or authenticated users).

-- FR-07, FR-43: suspend a user and cancel their future bookings.
create or replace function public.suspend_user(
  p_user uuid,
  p_actor uuid,
  p_reason text
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  update profiles
     set account_status = 'suspended', suspension_reason = p_reason
   where id = p_user;
  if not found then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;

  with cancelled as (
    update bookings b
       set status = 'cancelled',
           decided_by = p_actor,
           decided_at = now(),
           decision_reason = 'Account suspended: ' || p_reason
     where b.user_id = p_user
       and b.status in ('pending', 'confirmed')
       and b.start_time > now()
    returning b.id, b.user_id, b.resource_id
  ), notified as (
    insert into notifications (recipient_id, type, title, body, booking_id, resource_id)
    select c.user_id, 'booking_cancelled', 'Booking cancelled',
           'Your booking of ' || r.name || ' was cancelled because your account was suspended.',
           c.id, c.resource_id
      from cancelled c join resources r on r.id = c.resource_id
    returning 1
  )
  select count(*) into v_count from cancelled;

  insert into audit_log (actor_id, action, target_type, target_id, reason)
  values (p_actor, 'user.suspended', 'user', p_user, p_reason);

  return v_count;
end;
$$;

-- FR-17: create a blackout. Without p_confirm, conflicting bookings are
-- returned and nothing is written. With p_confirm, the blackout is created and
-- the conflicting bookings are cancelled and notified in one transaction.
create or replace function public.create_blackout(
  p_resource uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_reason text,
  p_actor uuid,
  p_confirm boolean
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_conflicts jsonb;
  v_blackout blackouts%rowtype;
  v_cancelled integer := 0;
begin
  -- Lock the conflicting rows so no status change races with this decision.
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', b.id, 'startTime', b.start_time, 'endTime', b.end_time, 'status', b.status)
           order by b.start_time), '[]'::jsonb)
    into v_conflicts
    from (
      select id, start_time, end_time, status
        from bookings
       where resource_id = p_resource
         and status in ('pending', 'confirmed')
         and start_time < p_end
         and end_time > p_start
       for update
    ) b;

  if jsonb_array_length(v_conflicts) > 0 and not p_confirm then
    return jsonb_build_object('status', 'conflict', 'conflicts', v_conflicts);
  end if;

  insert into blackouts (resource_id, start_time, end_time, reason, created_by)
  values (p_resource, p_start, p_end, p_reason, p_actor)
  returning * into v_blackout;

  if jsonb_array_length(v_conflicts) > 0 then
    with cancelled as (
      update bookings b
         set status = 'cancelled',
             decided_by = p_actor,
             decided_at = now(),
             decision_reason = 'Resource unavailable: ' || p_reason
       where b.resource_id = p_resource
         and b.status in ('pending', 'confirmed')
         and b.start_time < p_end
         and b.end_time > p_start
      returning b.id, b.user_id, b.resource_id
    ), notified as (
      insert into notifications (recipient_id, type, title, body, booking_id, resource_id)
      select c.user_id, 'booking_cancelled', 'Booking cancelled',
             'Your booking of ' || r.name || ' was cancelled: ' || p_reason,
             c.id, c.resource_id
        from cancelled c join resources r on r.id = c.resource_id
      returning 1
    ), audited as (
      insert into audit_log (actor_id, action, target_type, target_id, reason)
      select p_actor, 'booking.cancelled_by_staff', 'booking', c.id, 'Blackout: ' || p_reason
        from cancelled c
      returning 1
    )
    select count(*) into v_cancelled from cancelled;
  end if;

  insert into audit_log (actor_id, action, target_type, target_id, reason)
  values (p_actor, 'blackout.created', 'resource', p_resource, p_reason);

  return jsonb_build_object(
    'status', 'created',
    'cancelledCount', v_cancelled,
    'blackout', jsonb_build_object(
      'id', v_blackout.id,
      'resourceId', v_blackout.resource_id,
      'startTime', v_blackout.start_time,
      'endTime', v_blackout.end_time,
      'reason', v_blackout.reason
    )
  );
end;
$$;

-- FR-16: replace the weekly opening hours of a resource atomically.
-- p_windows: [{"weekday":1,"opensAt":"08:00","closesAt":"20:00"}, ...]
create or replace function public.replace_opening_hours(
  p_resource uuid,
  p_windows jsonb
) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from opening_hours where resource_id = p_resource;
  insert into opening_hours (resource_id, weekday, opens_at, closes_at)
  select p_resource,
         (w ->> 'weekday')::smallint,
         (w ->> 'opensAt')::time,
         (w ->> 'closesAt')::time
    from jsonb_array_elements(p_windows) as w;
end;
$$;

-- FR-48: platform statistics for a period (bookings by start time).
create or replace function public.admin_stats(
  p_from timestamptz,
  p_to timestamptz
) returns jsonb
language sql stable security definer set search_path = public as $$
  with period as (
    select * from bookings where start_time >= p_from and start_time < p_to
  ), by_status as (
    select status::text as status, count(*)::int as n from period group by status
  ), top as (
    select r.id, r.name, count(*)::int as bookings
      from period p join resources r on r.id = p.resource_id
     where p.status not in ('cancelled', 'rejected')
     group by r.id, r.name
     order by bookings desc, r.name
     limit 5
  )
  select jsonb_build_object(
    'users', (select count(*)::int from profiles),
    'activeResources', (select count(*)::int from resources where is_active),
    'bookingsByStatus', coalesce((select jsonb_object_agg(status, n) from by_status), '{}'::jsonb),
    'noShowRate', (
      select case when count(*) filter (where status in ('no_show', 'completed')) = 0 then 0
             else round(
               (count(*) filter (where status = 'no_show'))::numeric
               / (count(*) filter (where status in ('no_show', 'completed'))), 4)
             end
        from period
    ),
    'topResources', coalesce((select jsonb_agg(jsonb_build_object(
        'resourceId', id, 'name', name, 'bookings', bookings)) from top), '[]'::jsonb)
  );
$$;

revoke all on function public.suspend_user(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.create_blackout(uuid, timestamptz, timestamptz, text, uuid, boolean) from public, anon, authenticated;
revoke all on function public.replace_opening_hours(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_stats(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.suspend_user(uuid, uuid, text) to service_role;
grant execute on function public.create_blackout(uuid, timestamptz, timestamptz, text, uuid, boolean) to service_role;
grant execute on function public.replace_opening_hours(uuid, jsonb) to service_role;
grant execute on function public.admin_stats(timestamptz, timestamptz) to service_role;

-- Note: is_admin(), is_staff() and is_manager_of() stay executable by anon,
-- because RLS policies evaluated for guests call them. They only describe the
-- caller (auth.uid()), so they reveal nothing about other users.
