-- 0003_jobs.sql
-- Scheduled lifecycle jobs (spec section 10.4, FR-35 .. FR-37, FR-40).
-- Every function is idempotent: running it twice in the same minute changes
-- nothing the second time.

create extension if not exists pg_cron with schema pg_catalog;

-- FR-35: pending requests not decided before their start become expired.
create or replace function public.expire_pending() returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  with expired as (
    update bookings b
       set status = 'expired'
     where b.status = 'pending'
       and b.start_time <= now()
    returning b.id, b.user_id, b.resource_id
  ), notified as (
    insert into notifications (recipient_id, type, title, body, booking_id, resource_id)
    select e.user_id, 'booking_expired', 'Booking request expired',
           'Your request for ' || r.name || ' was not reviewed before it started.',
           e.id, e.resource_id
      from expired e join resources r on r.id = e.resource_id
    returning 1
  )
  select count(*) into v_count from expired;
  return v_count;
end;
$$;

-- FR-36: confirmed bookings without check-in after the grace period.
create or replace function public.mark_no_shows() returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_grace integer;
  v_count integer;
begin
  select checkin_grace_minutes into v_grace from app_settings where id;
  v_grace := coalesce(v_grace, 15);

  with missed as (
    update bookings b
       set status = 'no_show'
     where b.status = 'confirmed'
       and b.checked_in_at is null
       and b.start_time + make_interval(mins => v_grace) <= now()
    returning b.id, b.user_id, b.resource_id
  ), notified as (
    insert into notifications (recipient_id, type, title, body, booking_id, resource_id)
    select m.user_id, 'booking_no_show', 'No-show recorded',
           'You did not check in to ' || r.name || '. The slot was released.',
           m.id, m.resource_id
      from missed m join resources r on r.id = m.resource_id
    returning 1
  )
  select count(*) into v_count from missed;
  return v_count;
end;
$$;

-- FR-37: checked-in bookings whose end time has passed become completed.
create or replace function public.complete_bookings() returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  update bookings
     set status = 'completed'
   where status = 'confirmed'
     and checked_in_at is not null
     and end_time <= now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- FR-40: reminder before a confirmed booking starts (once per booking).
create or replace function public.send_reminders() returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_minutes integer;
  v_count integer;
begin
  select reminder_minutes into v_minutes from app_settings where id;
  v_minutes := coalesce(v_minutes, 30);

  with due as (
    update bookings b
       set reminder_sent_at = now()
     where b.status = 'confirmed'
       and b.reminder_sent_at is null
       and b.start_time > now()
       and b.start_time <= now() + make_interval(mins => v_minutes)
    returning b.id, b.user_id, b.resource_id, b.start_time
  ), notified as (
    insert into notifications (recipient_id, type, title, body, booking_id, resource_id)
    select d.user_id, 'booking_reminder', 'Booking starts soon',
           r.name || ' is booked for you soon. Remember to check in.',
           d.id, d.resource_id
      from due d join resources r on r.id = d.resource_id
    returning 1
  )
  select count(*) into v_count from due;
  return v_count;
end;
$$;

-- Runs the four jobs in a fixed order. Called by pg_cron every minute.
create or replace function public.run_booking_jobs() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_expired integer;
  v_no_show integer;
  v_completed integer;
  v_reminders integer;
begin
  v_expired := public.expire_pending();
  v_no_show := public.mark_no_shows();
  v_completed := public.complete_bookings();
  v_reminders := public.send_reminders();
  return jsonb_build_object(
    'expired', v_expired,
    'no_show', v_no_show,
    'completed', v_completed,
    'reminders', v_reminders
  );
end;
$$;

revoke all on function public.expire_pending() from public, anon, authenticated;
revoke all on function public.mark_no_shows() from public, anon, authenticated;
revoke all on function public.complete_bookings() from public, anon, authenticated;
revoke all on function public.send_reminders() from public, anon, authenticated;
revoke all on function public.run_booking_jobs() from public, anon, authenticated;
grant execute on function public.run_booking_jobs() to service_role;

-- Schedule (re-create so this migration can be re-applied safely).
do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'booking-lifecycle';
  perform cron.schedule('booking-lifecycle', '* * * * *', 'select public.run_booking_jobs()');
end;
$$;
