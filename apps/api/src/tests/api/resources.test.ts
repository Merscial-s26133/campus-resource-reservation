import { beforeEach, describe, expect, it } from 'vitest';
import { PNG_BYTES, SLOT, book, setup, type Harness } from './helpers.js';

let h: Harness;
beforeEach(() => {
  h = setup();
});

describe('GET /health', () => {
  it('section 8.1: answers without authentication', async () => {
    const res = await h.api().get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});

describe('GET /api/v1/resources', () => {
  it('FR-08 acceptance 1: guests browse active resources, sorted by name', async () => {
    h.addResource({ name: 'Old Room', isActive: false });
    const res = await h.api().get('/api/v1/resources');
    expect(res.status).toBe(200);
    expect(res.body.items.map((r: { name: string }) => r.name)).toEqual(['3D Printer', 'Study Room A-101']);
    expect(res.body.items[0]).toMatchObject({ category: { name: 'Study rooms' }, imageUrl: null });
    expect(res.body).toMatchObject({ page: 1, pageSize: 20, total: 2 });
  });

  it('FR-09: searches name, description and location', async () => {
    const res = await h.api().get('/api/v1/resources?q=printer');
    expect(res.body.items).toHaveLength(1);
    const byLocation = await h.api().get('/api/v1/resources?q=library');
    expect(byLocation.body.total).toBe(2);
  });

  it('FR-10: filters by category and minimum capacity', async () => {
    const res = await h.api().get(`/api/v1/resources?categoryId=${h.category.id}&minCapacity=2`);
    expect(res.body.items.map((r: { name: string }) => r.name)).toEqual(['Study Room A-101']);
  });

  it('FR-10: filters by availability on a date and time range', async () => {
    await book(h, h.users.alice, h.room);
    const res = await h
      .api()
      .get(`/api/v1/resources?availableFrom=${SLOT.startTime}&availableTo=${SLOT.endTime}`);
    expect(res.body.items.map((r: { name: string }) => r.name)).toEqual(['3D Printer']);
    const closed = await h.api().get('/api/v1/resources?availableFrom=2026-12-19T01:00:00Z&availableTo=2026-12-19T02:00:00Z');
    expect(closed.body.total).toBe(0);
  });

  it('paginates', async () => {
    const res = await h.api().get('/api/v1/resources?page=2&pageSize=1');
    expect(res.body).toMatchObject({ page: 2, pageSize: 1, total: 2 });
    expect(res.body.items).toHaveLength(1);
  });

  it('includes inactive resources only for admins', async () => {
    h.addResource({ name: 'Old Room', isActive: false });
    const guest = await h.api().get('/api/v1/resources?includeInactive=true');
    expect(guest.body.total).toBe(2);
    const admin = await h.api().get('/api/v1/resources?includeInactive=true').set('Authorization', h.as(h.users.admin));
    expect(admin.body.total).toBe(3);
  });

  it('rejects an incomplete availability filter', async () => {
    const res = await h.api().get('/api/v1/resources?availableFrom=2026-12-15T05:00:00Z');
    expect(res.status).toBe(400);
  });
});

describe('GET /api/v1/resources/:id', () => {
  it('FR-12: details with hours, rules and time zone, without managers for guests', async () => {
    const res = await h.api().get(`/api/v1/resources/${h.printer.id}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      name: '3D Printer',
      approvalMode: 'manual',
      slotMinutes: 60,
      timezone: 'Asia/Tokyo',
      canManage: false,
    });
    expect(res.body.openingHours).toHaveLength(5);
    expect(res.body.managers).toBeUndefined();
  });

  it('shows managers to the assigned manager', async () => {
    const res = await h.api().get(`/api/v1/resources/${h.printer.id}`).set('Authorization', h.as(h.users.manager));
    expect(res.body.canManage).toBe(true);
    expect(res.body.managers).toEqual([{ id: h.users.manager.id, displayName: 'Max Manager' }]);
  });

  it('FR-13: inactive resources are 404 for the public', async () => {
    const old = h.addResource({ name: 'Old Room', isActive: false });
    expect((await h.api().get(`/api/v1/resources/${old.id}`)).status).toBe(404);
    expect((await h.api().get(`/api/v1/resources/${old.id}`).set('Authorization', h.as(h.users.admin))).status).toBe(200);
  });

  it('validates the id', async () => {
    expect((await h.api().get('/api/v1/resources/not-a-uuid')).status).toBe(400);
  });
});

describe('POST /api/v1/resources', () => {
  const body = {
    categoryId: '10000000-0000-4000-8000-000000000001',
    name: 'Seminar Room',
    location: 'Building C',
    capacity: 20,
    approvalMode: 'manual',
    slotMinutes: 60,
    minDurationMinutes: 60,
    maxDurationMinutes: 240,
    maxAdvanceDays: 30,
    openingHours: [{ weekday: 1, opensAt: '09:00', closesAt: '17:00' }],
  };

  it('FR-14 acceptance 17: admin creates a resource with opening hours (audited)', async () => {
    const res = await h.api().post('/api/v1/resources').set('Authorization', h.as(h.users.admin)).send(body);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: 'Seminar Room', isActive: true, approvalMode: 'manual' });
    expect(res.body.openingHours).toEqual([{ weekday: 1, opensAt: '09:00', closesAt: '17:00' }]);
    expect(h.repo.audit.some((a) => a.action === 'resource.created' && a.targetId === res.body.id)).toBe(true);
  });

  it('managers and members cannot create resources', async () => {
    for (const user of [h.users.manager, h.users.alice]) {
      const res = await h.api().post('/api/v1/resources').set('Authorization', h.as(user)).send(body);
      expect(res.status).toBe(403);
    }
  });

  it('validates rules', async () => {
    const res = await h
      .api()
      .post('/api/v1/resources')
      .set('Authorization', h.as(h.users.admin))
      .send({ ...body, slotMinutes: 20, minDurationMinutes: 120, maxDurationMinutes: 60 });
    expect(res.status).toBe(400);
  });
});

describe('PATCH /api/v1/resources/:id', () => {
  it('FR-15: the assigned manager updates rules', async () => {
    const res = await h
      .api()
      .patch(`/api/v1/resources/${h.printer.id}`)
      .set('Authorization', h.as(h.users.manager))
      .send({ maxAdvanceDays: 60, description: 'Updated' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ maxAdvanceDays: 60, description: 'Updated' });
  });

  it('a manager cannot edit a resource they do not manage', async () => {
    const res = await h
      .api()
      .patch(`/api/v1/resources/${h.room.id}`)
      .set('Authorization', h.as(h.users.manager))
      .send({ capacity: 2 });
    expect(res.status).toBe(403);
  });

  it('only admins can change isActive', async () => {
    const res = await h
      .api()
      .patch(`/api/v1/resources/${h.printer.id}`)
      .set('Authorization', h.as(h.users.manager))
      .send({ isActive: false });
    expect(res.status).toBe(403);
  });
});

describe('POST /api/v1/resources/:id/deactivate', () => {
  it('FR-13: admin deactivates; bookings stay visible to their owner', async () => {
    const created = await book(h, h.users.alice, h.room);
    const res = await h.api().post(`/api/v1/resources/${h.room.id}/deactivate`).set('Authorization', h.as(h.users.admin));
    expect(res.status).toBe(200);
    expect(res.body.isActive).toBe(false);
    expect((await h.api().get('/api/v1/resources')).body.total).toBe(1);
    const mine = await h.api().get(`/api/v1/bookings/${created.body.id}`).set('Authorization', h.as(h.users.alice));
    expect(mine.status).toBe(200);
    expect(h.repo.audit.some((a) => a.action === 'resource.deactivated')).toBe(true);
  });

  it('is admin only', async () => {
    const res = await h.api().post(`/api/v1/resources/${h.printer.id}/deactivate`).set('Authorization', h.as(h.users.manager));
    expect(res.status).toBe(403);
  });
});

describe('photos', () => {
  it('FR-18: uploads a PNG checked by content, then deletes it', async () => {
    const res = await h
      .api()
      .post(`/api/v1/resources/${h.printer.id}/images`)
      .set('Authorization', h.as(h.users.manager))
      .attach('image', PNG_BYTES, { filename: 'photo.png', contentType: 'image/png' });
    expect(res.status).toBe(201);
    expect(res.body.url).toMatch(/^https:\/\/storage\.test\/resource-images\/.+\.png$/);
    expect(h.storage.files.size).toBe(1);

    const del = await h
      .api()
      .delete(`/api/v1/resources/${h.printer.id}/images/${res.body.id}`)
      .set('Authorization', h.as(h.users.manager));
    expect(del.status).toBe(204);
    expect(h.storage.files.size).toBe(0);
  });

  it('rejects a fake image with 415 even if named .png', async () => {
    const res = await h
      .api()
      .post(`/api/v1/resources/${h.printer.id}/images`)
      .set('Authorization', h.as(h.users.manager))
      .attach('image', Buffer.from('<svg></svg>'), { filename: 'evil.png', contentType: 'image/png' });
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('rejects files over 5 MB with 413', async () => {
    const big = Buffer.concat([PNG_BYTES, Buffer.alloc(5 * 1024 * 1024)]);
    const res = await h
      .api()
      .post(`/api/v1/resources/${h.printer.id}/images`)
      .set('Authorization', h.as(h.users.manager))
      .attach('image', big, { filename: 'big.png', contentType: 'image/png' });
    expect(res.status).toBe(413);
  });

  it('allows at most 3 photos', async () => {
    for (let i = 0; i < 3; i += 1) {
      const ok = await h
        .api()
        .post(`/api/v1/resources/${h.printer.id}/images`)
        .set('Authorization', h.as(h.users.admin))
        .attach('image', PNG_BYTES, { filename: `p${i}.png`, contentType: 'image/png' });
      expect(ok.status).toBe(201);
    }
    const res = await h
      .api()
      .post(`/api/v1/resources/${h.printer.id}/images`)
      .set('Authorization', h.as(h.users.admin))
      .attach('image', PNG_BYTES, { filename: 'p4.png', contentType: 'image/png' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('IMAGE_LIMIT_REACHED');
  });

  it('members cannot upload', async () => {
    const res = await h
      .api()
      .post(`/api/v1/resources/${h.room.id}/images`)
      .set('Authorization', h.as(h.users.alice))
      .attach('image', PNG_BYTES, { filename: 'p.png', contentType: 'image/png' });
    expect(res.status).toBe(403);
  });
});

describe('PUT /api/v1/resources/:id/opening-hours', () => {
  it('FR-16: replaces weekly hours', async () => {
    const res = await h
      .api()
      .put(`/api/v1/resources/${h.printer.id}/opening-hours`)
      .set('Authorization', h.as(h.users.manager))
      .send({ openingHours: [{ weekday: 6, opensAt: '10:00', closesAt: '14:00' }] });
    expect(res.status).toBe(200);
    expect(res.body.openingHours).toEqual([{ weekday: 6, opensAt: '10:00', closesAt: '14:00' }]);
  });

  it('rejects overlapping windows', async () => {
    const res = await h
      .api()
      .put(`/api/v1/resources/${h.printer.id}/opening-hours`)
      .set('Authorization', h.as(h.users.manager))
      .send({
        openingHours: [
          { weekday: 1, opensAt: '08:00', closesAt: '12:00' },
          { weekday: 1, opensAt: '11:00', closesAt: '13:00' },
        ],
      });
    expect(res.status).toBe(400);
  });
});

describe('blackouts', () => {
  const period = { startTime: '2026-12-15T00:00:00.000Z', endTime: '2026-12-15T09:00:00.000Z', reason: 'Maintenance' };

  it('FR-17: creates a blackout and lists it publicly', async () => {
    const res = await h
      .api()
      .post(`/api/v1/resources/${h.room.id}/blackouts`)
      .set('Authorization', h.as(h.users.admin))
      .send(period);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: 'created', cancelledCount: 0 });
    const list = await h.api().get(`/api/v1/resources/${h.room.id}/blackouts`);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ reason: 'Maintenance' });
  });

  it('FR-17: overlapping bookings require confirmation, then are cancelled and notified', async () => {
    const created = await book(h, h.users.alice, h.room);
    const first = await h
      .api()
      .post(`/api/v1/resources/${h.room.id}/blackouts`)
      .set('Authorization', h.as(h.users.admin))
      .send(period);
    expect(first.status).toBe(409);
    expect(first.body.error.code).toBe('BLACKOUT_CONFLICT');
    expect(first.body.error.details).toHaveLength(1);

    const confirmed = await h
      .api()
      .post(`/api/v1/resources/${h.room.id}/blackouts?confirm=true`)
      .set('Authorization', h.as(h.users.admin))
      .send(period);
    expect(confirmed.status).toBe(201);
    expect(confirmed.body.cancelledCount).toBe(1);
    expect(h.repo.bookings.get(created.body.id)?.status).toBe('cancelled');
    expect(h.repo.notifications.some((n) => n.type === 'booking_cancelled' && n.recipientId === h.users.alice.id)).toBe(true);
  });

  it('removes a blackout', async () => {
    const res = await h
      .api()
      .post(`/api/v1/resources/${h.room.id}/blackouts`)
      .set('Authorization', h.as(h.users.admin))
      .send(period);
    const del = await h
      .api()
      .delete(`/api/v1/resources/${h.room.id}/blackouts/${res.body.blackout.id}`)
      .set('Authorization', h.as(h.users.admin));
    expect(del.status).toBe(204);
  });

  it('members cannot create blackouts', async () => {
    const res = await h
      .api()
      .post(`/api/v1/resources/${h.room.id}/blackouts`)
      .set('Authorization', h.as(h.users.alice))
      .send(period);
    expect(res.status).toBe(403);
  });
});

describe('manager assignment', () => {
  it('FR-20 acceptance 17: admin assigns a member, who becomes a manager (audited)', async () => {
    const res = await h
      .api()
      .put(`/api/v1/resources/${h.room.id}/managers/${h.users.bob.id}`)
      .set('Authorization', h.as(h.users.admin));
    expect(res.status).toBe(200);
    expect(res.body.managers).toEqual([{ id: h.users.bob.id, displayName: 'Bob Member' }]);
    expect(h.repo.profiles.get(h.users.bob.id)?.role).toBe('manager');
    expect(h.repo.audit.some((a) => a.action === 'manager.assigned')).toBe(true);
  });

  it('admin removes a manager', async () => {
    const res = await h
      .api()
      .delete(`/api/v1/resources/${h.printer.id}/managers/${h.users.manager.id}`)
      .set('Authorization', h.as(h.users.admin));
    expect(res.status).toBe(200);
    expect(res.body.managers).toEqual([]);
  });

  it('is admin only', async () => {
    const res = await h
      .api()
      .put(`/api/v1/resources/${h.printer.id}/managers/${h.users.bob.id}`)
      .set('Authorization', h.as(h.users.manager));
    expect(res.status).toBe(403);
  });
});

describe('GET /api/v1/resources/:id/availability', () => {
  it('FR-25 acceptance 16: busy periods never contain identity or purpose', async () => {
    await book(h, h.users.alice, h.room);
    const res = await h
      .api()
      .get(`/api/v1/resources/${h.room.id}/availability?from=2026-12-14T15:00:00Z&to=2026-12-15T15:00:00Z`);
    expect(res.status).toBe(200);
    expect(res.body.busy).toEqual([SLOT]);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain(h.users.alice.id);
    expect(text).not.toContain('Group project meeting');
    expect(res.body.free.length).toBeGreaterThan(0);
    expect(res.body.timezone).toBe('Asia/Tokyo');
  });

  it('limits the range to 31 days', async () => {
    const res = await h
      .api()
      .get(`/api/v1/resources/${h.room.id}/availability?from=2026-12-01T00:00:00Z&to=2027-02-01T00:00:00Z`);
    expect(res.status).toBe(400);
  });
});
