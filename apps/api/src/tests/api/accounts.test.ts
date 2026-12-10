import { beforeEach, describe, expect, it } from 'vitest';
import { book, setup, type Harness } from './helpers.js';

let h: Harness;
beforeEach(() => {
  h = setup();
});

describe('GET/PATCH /api/v1/me', () => {
  it('returns the profile, role and managed resources', async () => {
    const res = await h.api().get('/api/v1/me').set('Authorization', h.as(h.users.manager));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ displayName: 'Max Manager', role: 'manager', managedResourceIds: [h.printer.id] });
  });

  it('FR-05: updates display name and theme', async () => {
    const res = await h
      .api()
      .patch('/api/v1/me')
      .set('Authorization', h.as(h.users.alice))
      .send({ displayName: 'Alice L.', theme: 'dark' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ displayName: 'Alice L.', theme: 'dark', role: 'member' });
  });

  it('cannot change the role through /me', async () => {
    const res = await h.api().patch('/api/v1/me').set('Authorization', h.as(h.users.alice)).send({ role: 'admin' });
    expect(res.status).toBe(400);
    expect(h.repo.profiles.get(h.users.alice.id)?.role).toBe('member');
  });

  it('requires authentication', async () => {
    expect((await h.api().get('/api/v1/me')).status).toBe(401);
  });
});

describe('categories', () => {
  it('GET is public', async () => {
    const res = await h.api().get('/api/v1/categories');
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([{ id: h.category.id, name: 'Study rooms', resourceCount: 2 }]);
  });

  it('FR-19: admin creates and renames', async () => {
    const created = await h.api().post('/api/v1/categories').set('Authorization', h.as(h.users.admin)).send({ name: 'Sports' });
    expect(created.status).toBe(201);
    const renamed = await h
      .api()
      .patch(`/api/v1/categories/${created.body.id}`)
      .set('Authorization', h.as(h.users.admin))
      .send({ name: 'Sports courts' });
    expect(renamed.body.name).toBe('Sports courts');
  });

  it('rejects duplicates', async () => {
    const res = await h.api().post('/api/v1/categories').set('Authorization', h.as(h.users.admin)).send({ name: 'Study rooms' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CATEGORY_EXISTS');
  });

  it('FR-19: a category with resources cannot be deleted (409 CATEGORY_IN_USE)', async () => {
    const res = await h.api().delete(`/api/v1/categories/${h.category.id}`).set('Authorization', h.as(h.users.admin));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CATEGORY_IN_USE');
  });

  it('deletes an empty category', async () => {
    const created = await h.api().post('/api/v1/categories').set('Authorization', h.as(h.users.admin)).send({ name: 'Empty' });
    const res = await h.api().delete(`/api/v1/categories/${created.body.id}`).set('Authorization', h.as(h.users.admin));
    expect(res.status).toBe(204);
  });

  it('members cannot write categories', async () => {
    const res = await h.api().post('/api/v1/categories').set('Authorization', h.as(h.users.alice)).send({ name: 'Mine' });
    expect(res.status).toBe(403);
  });
});

describe('notifications', () => {
  it('FR-39, FR-42: lists with unread count, marks one and all as read', async () => {
    await book(h, h.users.alice, h.room);
    await book(h, h.users.alice, h.room, { startTime: '2026-12-16T05:00:00.000Z', endTime: '2026-12-16T06:00:00.000Z' });

    const list = await h.api().get('/api/v1/notifications').set('Authorization', h.as(h.users.alice));
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ total: 2, unread: 2 });
    expect(list.body.items[0]).toMatchObject({ type: 'booking_confirmed' });
    expect(list.body.items[0].bookingId).toBeTruthy();

    const one = await h
      .api()
      .post(`/api/v1/notifications/${list.body.items[0].id}/read`)
      .set('Authorization', h.as(h.users.alice));
    expect(one.status).toBe(200);
    expect(one.body.readAt).toBeTruthy();

    const all = await h.api().post('/api/v1/notifications/read-all').set('Authorization', h.as(h.users.alice));
    expect(all.body).toEqual({ updated: 1 });

    const after = await h.api().get('/api/v1/notifications?unreadOnly=true').set('Authorization', h.as(h.users.alice));
    expect(after.body).toMatchObject({ total: 0, unread: 0 });
  });

  it('a user cannot read or mark another user notification', async () => {
    await book(h, h.users.alice, h.room);
    const id = h.repo.notifications[0]?.id;
    const bobList = await h.api().get('/api/v1/notifications').set('Authorization', h.as(h.users.bob));
    expect(bobList.body.total).toBe(0);
    const res = await h.api().post(`/api/v1/notifications/${id}/read`).set('Authorization', h.as(h.users.bob));
    expect(res.status).toBe(404);
  });
});

describe('admin', () => {
  it('FR-43: lists and searches users', async () => {
    const res = await h.api().get('/api/v1/admin/users?q=bob').set('Authorization', h.as(h.users.admin));
    expect(res.status).toBe(200);
    expect(res.body.items.map((u: { displayName: string }) => u.displayName)).toEqual(['Bob Member']);
  });

  it('is admin only', async () => {
    for (const user of [h.users.manager, h.users.alice]) {
      expect((await h.api().get('/api/v1/admin/users').set('Authorization', h.as(user))).status).toBe(403);
    }
    expect((await h.api().get('/api/v1/admin/users')).status).toBe(401);
  });

  it('FR-43 acceptance 17: changes a role (audited); demotion removes assignments', async () => {
    const res = await h
      .api()
      .patch(`/api/v1/admin/users/${h.users.manager.id}/role`)
      .set('Authorization', h.as(h.users.admin))
      .send({ role: 'member' });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('member');
    expect(h.repo.managers).toHaveLength(0);
    expect(h.repo.audit.some((a) => a.action === 'user.role_changed' && a.reason === 'manager -> member')).toBe(true);
  });

  it('an admin cannot change their own role', async () => {
    const res = await h
      .api()
      .patch(`/api/v1/admin/users/${h.users.admin.id}/role`)
      .set('Authorization', h.as(h.users.admin))
      .send({ role: 'member' });
    expect(res.status).toBe(403);
  });

  it('FR-07 acceptance 18: suspension cancels future bookings and blocks writes', async () => {
    const created = await book(h, h.users.alice, h.room);
    const noReason = await h
      .api()
      .post(`/api/v1/admin/users/${h.users.alice.id}/suspend`)
      .set('Authorization', h.as(h.users.admin))
      .send({});
    expect(noReason.status).toBe(400);

    const res = await h
      .api()
      .post(`/api/v1/admin/users/${h.users.alice.id}/suspend`)
      .set('Authorization', h.as(h.users.admin))
      .send({ reason: 'Repeated no-shows' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ cancelledBookings: 1, user: { accountStatus: 'suspended' } });
    expect(h.repo.bookings.get(created.body.id)?.status).toBe('cancelled');
    expect(h.repo.audit.some((a) => a.action === 'user.suspended')).toBe(true);

    const attempt = await book(h, h.users.alice, h.room);
    expect(attempt.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('reactivates a user (audited)', async () => {
    h.repo.profiles.get(h.users.bob.id)!.accountStatus = 'suspended';
    const res = await h
      .api()
      .post(`/api/v1/admin/users/${h.users.bob.id}/reactivate`)
      .set('Authorization', h.as(h.users.admin));
    expect(res.status).toBe(200);
    expect(res.body.accountStatus).toBe('active');
    expect(h.repo.audit.some((a) => a.action === 'user.reactivated')).toBe(true);
  });

  it('FR-48: statistics for a period', async () => {
    await book(h, h.users.alice, h.room);
    const res = await h
      .api()
      .get('/api/v1/admin/stats?from=2026-12-01T00:00:00Z&to=2027-01-01T00:00:00Z')
      .set('Authorization', h.as(h.users.admin));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      users: 4,
      activeResources: 2,
      bookingsByStatus: { confirmed: 1 },
      noShowRate: 0,
      topResources: [{ resourceId: h.room.id, bookings: 1 }],
    });
  });

  it('FR-45 acceptance 19: filters the audit log', async () => {
    await h
      .api()
      .post(`/api/v1/admin/users/${h.users.bob.id}/suspend`)
      .set('Authorization', h.as(h.users.admin))
      .send({ reason: 'Spam' });
    const res = await h
      .api()
      .get('/api/v1/admin/audit-log?action=user.suspended')
      .set('Authorization', h.as(h.users.admin));
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({ actorName: 'Ada Admin', targetId: h.users.bob.id, reason: 'Spam' });
  });
});

describe('errors and security headers', () => {
  it('unknown routes return the standard error body', async () => {
    const res = await h.api().get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found', details: [] } });
  });

  it('malformed JSON is a 400 VALIDATION_ERROR', async () => {
    const res = await h
      .api()
      .post('/api/v1/bookings')
      .set('Authorization', h.as(h.users.alice))
      .set('Content-Type', 'application/json')
      .send('{"oops"');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('sets helmet headers and allows only the frontend origin', async () => {
    const allowed = await h.api().get('/health').set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowed.headers['x-content-type-options']).toBe('nosniff');
    const other = await h.api().get('/health').set('Origin', 'https://evil.example');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});
