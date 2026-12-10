// Integration tests against a real Supabase project (spec section 11.2).
// Run with: npm run test:integration (needs SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY in apps/api/.env or the environment).
// The suite creates its own users, category and resources and removes them.
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { silentLogger } from '../../deps.js';
import { addDaysToDate, localParts, zonedToUtc } from '../../domain/time.js';
import { SupabaseAuthGateway, SupabaseStorageGateway } from '../../lib/supabase.js';
import { SupabaseRepository } from '../../repositories/supabase.repository.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const configured = !!(url && anonKey && serviceKey);
const TZ = 'Asia/Tokyo';

describe.skipIf(!configured)('Supabase integration', () => {
  let service: SupabaseClient;
  let app: ReturnType<typeof createApp>;
  const tag = `it-${randomUUID().slice(0, 8)}`;
  const users: Record<string, { id: string; token: string; client: SupabaseClient }> = {};
  let categoryId = '';
  let autoResourceId = '';
  let manualResourceId = '';

  /** A future weekday slot in campus time, `dayOffset` days from now. */
  function slot(dayOffset: number, hour: number, minutes = 60) {
    let date = addDaysToDate(localParts(new Date(), TZ).date, dayOffset);
    while ([0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay())) date = addDaysToDate(date, 1);
    const start = zonedToUtc(date, hour * 60, TZ);
    const end = new Date(start.getTime() + minutes * 60_000);
    return { startTime: start.toISOString(), endTime: end.toISOString() };
  }

  async function createUser(key: string) {
    const email = `${tag}-${key}@example.com`;
    const password = `Pw-${randomUUID()}`;
    const { data, error } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: `${key} ${tag}` },
    });
    if (error || !data.user) throw error ?? new Error('createUser failed');
    const client = createClient(url!, anonKey!, { auth: { persistSession: false } });
    const signIn = await client.auth.signInWithPassword({ email, password });
    if (signIn.error || !signIn.data.session) throw signIn.error ?? new Error('signIn failed');
    users[key] = { id: data.user.id, token: signIn.data.session.access_token, client };
  }

  const auth = (key: string) => `Bearer ${users[key]!.token}`;

  beforeAll(async () => {
    service = createClient(url!, serviceKey!, { auth: { persistSession: false } });
    app = createApp({
      config: {
        nodeEnv: 'test',
        port: 0,
        supabaseUrl: url!,
        supabaseAnonKey: anonKey!,
        supabaseServiceRoleKey: serviceKey!,
        frontendOrigins: ['http://localhost:5173'],
        campusTimezone: TZ,
        maxActiveBookingsPerUser: 50,
        checkinGraceMinutes: 15,
      },
      repo: new SupabaseRepository(service),
      auth: new SupabaseAuthGateway(service),
      storage: new SupabaseStorageGateway(service),
      clock: () => new Date(),
      logger: silentLogger,
      disableRateLimit: true,
    });

    for (const key of ['admin', 'manager', 'alice', 'bob']) await createUser(key);
    await service.from('profiles').update({ role: 'admin' }).eq('id', users.admin!.id);
    await service.from('profiles').update({ role: 'manager' }).eq('id', users.manager!.id);

    const category = await service.from('categories').insert({ name: `Test ${tag}` }).select('id').single();
    categoryId = (category.data as { id: string }).id;
    const resources = await service
      .from('resources')
      .insert([
        { category_id: categoryId, name: `Auto ${tag}`, location: 'Test', capacity: 4, approval_mode: 'auto', max_advance_days: 60 },
        { category_id: categoryId, name: `Manual ${tag}`, location: 'Test', capacity: 4, approval_mode: 'manual', max_advance_days: 60 },
      ])
      .select('id, approval_mode');
    for (const r of resources.data as { id: string; approval_mode: string }[]) {
      if (r.approval_mode === 'auto') autoResourceId = r.id;
      else manualResourceId = r.id;
    }
    const hours = [autoResourceId, manualResourceId].flatMap((resource_id) =>
      [1, 2, 3, 4, 5].map((weekday) => ({ resource_id, weekday, opens_at: '00:00', closes_at: '24:00' })),
    );
    await service.from('opening_hours').insert(hours);
    await service.from('resource_managers').insert({ resource_id: manualResourceId, user_id: users.manager!.id });
  }, 120_000);

  afterAll(async () => {
    if (!service) return;
    const ids = [autoResourceId, manualResourceId].filter(Boolean);
    if (ids.length) {
      await service.from('notifications').delete().in('resource_id', ids);
      await service.from('bookings').delete().in('resource_id', ids);
      await service.from('resources').delete().in('id', ids);
    }
    if (categoryId) await service.from('categories').delete().eq('id', categoryId);
    const userIds = Object.values(users).map((u) => u.id);
    if (userIds.length) await service.from('audit_log').delete().in('actor_id', userIds);
    for (const u of Object.values(users)) await service.auth.admin.deleteUser(u.id);
  }, 120_000);

  it('registration creates a member profile (trigger) and /me returns it', async () => {
    const res = await request(app).get('/api/v1/me').set('Authorization', auth('alice'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: users.alice!.id, role: 'member', accountStatus: 'active' });
    expect(res.body.displayName).toContain('alice');
  });

  it('NFR-13: 10 parallel requests for the same slot give one 201 and nine 409', async () => {
    const s = slot(3, 10);
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        request(app)
          .post('/api/v1/bookings')
          .set('Authorization', auth(i % 2 === 0 ? 'alice' : 'bob'))
          .send({ resourceId: autoResourceId, ...s, purpose: 'Concurrency test', attendees: 1 }),
      ),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((x) => x === 201)).toHaveLength(1);
    expect(statuses.filter((x) => x === 409)).toHaveLength(9);
    for (const r of results.filter((x) => x.status === 409)) expect(r.body.error.code).toBe('BOOKING_OVERLAP');
  });

  it('auto and manual approval modes, with manager approval and notification', async () => {
    const auto = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', auth('alice'))
      .send({ resourceId: autoResourceId, ...slot(4, 9), purpose: 'Auto booking', attendees: 2 });
    expect(auto.status).toBe(201);
    expect(auto.body.status).toBe('confirmed');

    const manual = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', auth('alice'))
      .send({ resourceId: manualResourceId, ...slot(4, 9), purpose: 'Manual booking', attendees: 2 });
    expect(manual.status).toBe(201);
    expect(manual.body.status).toBe('pending');

    const approve = await request(app)
      .post(`/api/v1/bookings/${manual.body.id}/approve`)
      .set('Authorization', auth('manager'));
    expect(approve.status).toBe(200);
    expect(approve.body.status).toBe('confirmed');

    const notes = await request(app).get('/api/v1/notifications').set('Authorization', auth('alice'));
    expect(notes.body.items.map((n: { type: string }) => n.type)).toContain('booking_approved');
  });

  it('RLS: a member cannot read another member booking or notifications directly', async () => {
    const created = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', auth('alice'))
      .send({ resourceId: autoResourceId, ...slot(5, 11), purpose: 'Private purpose', attendees: 1 });
    expect(created.status).toBe(201);

    const bobBookings = await users.bob!.client.from('bookings').select('*').eq('id', created.body.id);
    expect(bobBookings.error).toBeNull();
    expect(bobBookings.data).toEqual([]);
    const bobNotes = await users.bob!.client.from('notifications').select('*').eq('recipient_id', users.alice!.id);
    expect(bobNotes.data).toEqual([]);

    const own = await users.alice!.client.from('bookings').select('id').eq('id', created.body.id);
    expect(own.data).toHaveLength(1);

    const insert = await users.bob!.client.from('bookings').insert({
      resource_id: autoResourceId,
      user_id: users.bob!.id,
      start_time: slot(6, 10).startTime,
      end_time: slot(6, 10).endTime,
      purpose: 'Bypass the API',
      status: 'confirmed',
    });
    expect(insert.error).not.toBeNull();

    const escalate = await users.bob!.client.from('profiles').update({ role: 'admin' }).eq('id', users.bob!.id);
    expect(escalate.error).not.toBeNull();
  });

  it('FR-30: public availability never contains user_id or purpose', async () => {
    const s = slot(5, 11);
    const from = new Date(new Date(s.startTime).getTime() - 86_400_000).toISOString();
    const to = new Date(new Date(s.endTime).getTime() + 86_400_000).toISOString();
    const res = await request(app).get(`/api/v1/resources/${autoResourceId}/availability?from=${from}&to=${to}`);
    expect(res.status).toBe(200);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain(users.alice!.id);
    expect(text).not.toContain('Private purpose');

    const anon = createClient(url!, anonKey!, { auth: { persistSession: false } });
    const rpc = await anon.rpc('public_busy_periods', { p_resource: autoResourceId, p_from: from, p_to: to });
    expect(rpc.error).toBeNull();
    for (const row of rpc.data as Record<string, unknown>[]) expect(Object.keys(row).sort()).toEqual(['end_time', 'start_time']);
  });

  it('scheduled jobs: expiry, no-show, completion and reminders are applied and idempotent', async () => {
    const now = Date.now();
    const iso = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
    const rows = [
      { purpose: 'job expire', status: 'pending', start_time: iso(-60), end_time: iso(-30), resource_id: manualResourceId },
      { purpose: 'job no-show', status: 'confirmed', start_time: iso(-180), end_time: iso(-120), resource_id: autoResourceId },
      { purpose: 'job complete', status: 'confirmed', start_time: iso(-300), end_time: iso(-240), resource_id: autoResourceId, checked_in_at: iso(-300) },
      { purpose: 'job reminder', status: 'confirmed', start_time: iso(20), end_time: iso(80), resource_id: autoResourceId },
    ].map((r) => ({ ...r, user_id: users.bob!.id, attendees: 1 }));
    const inserted = await service.from('bookings').insert(rows).select('id, purpose');
    expect(inserted.error).toBeNull();
    const idOf = (purpose: string) => (inserted.data as { id: string; purpose: string }[]).find((r) => r.purpose === purpose)!.id;

    const first = await service.rpc('run_booking_jobs');
    expect(first.error).toBeNull();
    await service.rpc('run_booking_jobs');

    const statuses = await service.from('bookings').select('id, status, reminder_sent_at').in('id', rows.length ? (inserted.data as { id: string }[]).map((r) => r.id) : []);
    const byId = new Map((statuses.data as { id: string; status: string; reminder_sent_at: string | null }[]).map((r) => [r.id, r]));
    expect(byId.get(idOf('job expire'))?.status).toBe('expired');
    expect(byId.get(idOf('job no-show'))?.status).toBe('no_show');
    expect(byId.get(idOf('job complete'))?.status).toBe('completed');
    expect(byId.get(idOf('job reminder'))?.reminder_sent_at).not.toBeNull();

    const reminders = await service
      .from('notifications')
      .select('id')
      .eq('booking_id', idOf('job reminder'))
      .eq('type', 'booking_reminder');
    expect(reminders.data).toHaveLength(1);

    // FR-40: expiry and no-show are notified once each, even after two runs.
    for (const [purpose, type] of [
      ['job expire', 'booking_expired'],
      ['job no-show', 'booking_no_show'],
    ] as const) {
      const notes = await service.from('notifications').select('id').eq('booking_id', idOf(purpose)).eq('type', type);
      expect(notes.error).toBeNull();
      expect(notes.data).toHaveLength(1);
    }
  });

  it('suspension cancels future bookings and is audited', async () => {
    const created = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', auth('bob'))
      .send({ resourceId: autoResourceId, ...slot(7, 13), purpose: 'Will be cancelled', attendees: 1 });
    expect(created.status).toBe(201);
    const res = await request(app)
      .post(`/api/v1/admin/users/${users.bob!.id}/suspend`)
      .set('Authorization', auth('admin'))
      .send({ reason: 'Integration test' });
    expect(res.status).toBe(200);
    expect(res.body.cancelledBookings).toBeGreaterThanOrEqual(1);
    const booking = await service.from('bookings').select('status').eq('id', created.body.id).single();
    expect((booking.data as { status: string }).status).toBe('cancelled');
    const audit = await request(app).get('/api/v1/admin/audit-log?action=user.suspended').set('Authorization', auth('admin'));
    expect(audit.body.items.some((a: { targetId: string }) => a.targetId === users.bob!.id)).toBe(true);
  });
});
