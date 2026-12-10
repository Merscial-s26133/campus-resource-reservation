-- seed.sql
-- Sample categories, resources and opening hours (deployment plan step 10).
-- Safe to run more than once.

insert into categories (id, name) values
  ('10000000-0000-4000-8000-000000000001', 'Study rooms'),
  ('10000000-0000-4000-8000-000000000002', 'Laboratory equipment'),
  ('10000000-0000-4000-8000-000000000003', 'Sports courts'),
  ('10000000-0000-4000-8000-000000000004', 'Audio-visual equipment')
on conflict (id) do nothing;

insert into resources (id, category_id, name, description, location, capacity,
                       approval_mode, slot_minutes, min_duration_minutes,
                       max_duration_minutes, max_advance_days) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
   'Study Room A-101', 'Quiet room with a whiteboard and a wall screen.',
   'Library, 1st floor', 6, 'auto', 30, 30, 180, 14),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001',
   'Group Room B-204', 'Large room for group projects, 12 seats and a projector.',
   'Building B, 2nd floor', 12, 'auto', 30, 60, 240, 30),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002',
   '3D Printer (Prusa MK4)', 'Requires a short safety briefing. Filament provided.',
   'Engineering Lab E-12', 1, 'manual', 60, 60, 240, 30),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000002',
   'Oscilloscope Bench 2', 'Digital oscilloscope, signal generator and power supply.',
   'Electronics Lab E-05', 2, 'manual', 30, 30, 180, 21),
  ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000003',
   'Tennis Court 1', 'Outdoor hard court. Bring your own rackets.',
   'Sports Centre', 4, 'auto', 60, 60, 120, 7),
  ('20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000004',
   'Portable Projector P-3', 'Full HD projector with HDMI and USB-C adapters.',
   'IT Help Desk', 1, 'auto', 30, 30, 240, 14)
on conflict (id) do nothing;

-- Opening hours: weekdays 1..5 = Monday..Friday, 6 = Saturday, 0 = Sunday.
insert into opening_hours (resource_id, weekday, opens_at, closes_at)
select r.id, d.weekday, h.opens_at, h.closes_at
from resources r
cross join lateral (values (1), (2), (3), (4), (5)) as d(weekday)
cross join lateral (
  select case when r.id = '20000000-0000-4000-8000-000000000005'::uuid
              then time '07:00' else time '08:00' end as opens_at,
         case when r.id = '20000000-0000-4000-8000-000000000005'::uuid
              then time '21:00' else time '20:00' end as closes_at
) as h
where r.id::text like '20000000-0000-4000-8000-%'
  and not exists (select 1 from opening_hours o where o.resource_id = r.id);

-- Saturday mornings for study rooms and the tennis court.
insert into opening_hours (resource_id, weekday, opens_at, closes_at)
select r.id, 6, time '09:00', time '13:00'
from resources r
where r.id in ('20000000-0000-4000-8000-000000000001',
               '20000000-0000-4000-8000-000000000002',
               '20000000-0000-4000-8000-000000000005')
  and not exists (
    select 1 from opening_hours o where o.resource_id = r.id and o.weekday = 6
  );
