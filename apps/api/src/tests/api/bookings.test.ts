import { beforeEach, describe, expect, it } from 'vitest';
import { SLOT, book, setup, type Harness } from './helpers.js';

let h: Harness;
beforeEach(() => {
  h = setup();
});

describe('POST /api/v1/bookings', () => {
  it('acceptance 3: a guest gets 401', async () => {
    const res = await h.api().post('/api/v1/bookings').send({ resourceId: h.room.id, ...SLOT, purpose: 'Study' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('FR-24 acceptance 4: an auto resource confirms immediately', async () => {
    const res = await book(h, h.users.alice, h.room);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ resourceId: h.room.id, status: 'confirmed', ...SLOT, attendees: 1 });
    const notes = h.repo.notifications.filter((n) => n.recipientId === h.users.alice.id);
    expect(notes.map((n) => n.type)).toEqual(['booking_confirmed']);
  });

  it('FR-24 acceptance 5: a manual resource starts pending and notifies its managers', async () => {
    const res = await book(h, h.users.alice, h.printer, {
      startTime: '2026-12-15T05:00:00.000Z',
      endTime: '2026-12-15T06:00:00.000Z',
    });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('pending');
    const notes = h.repo.notifications.filter((n) => n.type === 'booking_pending_approval');
    expect(notes.map((n) => n.recipientId)).toEqual([h.users.manager.id]);
  });

  it('FR-21 acceptance 6: an overlapping booking gets 409 BOOKING_OVERLAP', async () => {
    expect((await book(h, h.users.alice, h.room)).status).toBe(201);
    const res = await book(h, h.users.bob, h.room, {
      startTime: '2026-12-15T06:00:00.000Z',
      endTime: '2026-12-15T07:00:00.000Z',
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('BOOKING_OVERLAP');
  });

  it('FR-21: back-to-back bookings are allowed (half-open ranges)', async () => {
    expect((await book(h, h.users.alice, h.room)).status).toBe(201);
    const res = await book(h, h.users.bob, h.room, {
      startTime: '2026-12-15T06:30:00.000Z',
      endTime: '2026-12-15T07:00:00.000Z',
    });
    expect(res.status).toBe(201);
  });

  it('NFR-13 acceptance 7: ten simultaneous requests produce one success and nine 409', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => book(h, h.users.alice, h.room)));
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(9);
  });

  it.each([
    ['PAST_START', { startTime: '2026-12-13T05:00:00.000Z', endTime: '2026-12-13T06:00:00.000Z' }, 400],
    ['NOT_ON_SLOT_GRID', { startTime: '2026-12-15T05:10:00.000Z', endTime: '2026-12-15T06:10:00.000Z' }, 400],
    ['INVALID_DURATION', { startTime: '2026-12-15T00:00:00.000Z', endTime: '2026-12-15T04:00:00.000Z' }, 400],
    ['TOO_FAR_IN_ADVANCE', { startTime: '2026-12-29T05:00:00.000Z', endTime: '2026-12-29T06:00:00.000Z' }, 400],
    ['OUTSIDE_OPENING_HOURS', { startTime: '2026-12-15T11:00:00.000Z', endTime: '2026-12-15T12:00:00.000Z' }, 400],
  ])('acceptance 8: rejects with %s', async (code, slot, status) => {
    const res = await book(h, h.users.alice, h.room, slot);
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
  });

  it('acceptance 8: rejects a booking inside a blackout with BLACKOUT_PERIOD', async () => {
    h.repo.blackouts.set('b1', {
      id: 'b1',
      resourceId: h.room.id,
      startTime: '2026-12-15T04:00:00.000Z',
      endTime: '2026-12-15T09:00:00.000Z',
      reason: 'Maintenance',
      createdBy: h.users.admin.id,
    });
    const res = await book(h, h.users.alice, h.room);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('BLACKOUT_PERIOD');
  });

  it('rejects too many attendees with CAPACITY_EXCEEDED', async () => {
    const res = await book(h, h.users.alice, h.room, SLOT, { attendees: 7 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CAPACITY_EXCEEDED');
  });

  it('enforces MAX_ACTIVE_BOOKINGS_PER_USER with BOOKING_LIMIT_REACHED', async () => {
    // Five one-hour bookings on Tuesday, 09:00 to 14:00 Tokyo time.
    for (let hour = 0; hour < 5; hour += 1) {
      const res = await book(h, h.users.alice, h.room, {
        startTime: `2026-12-15T0${hour}:00:00.000Z`,
        endTime: `2026-12-15T0${hour + 1}:00:00.000Z`,
      });
      expect(res.status).toBe(201);
    }
    const res = await book(h, h.users.alice, h.room, {
      startTime: '2026-12-15T07:00:00.000Z',
      endTime: '2026-12-15T08:00:00.000Z',
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('BOOKING_LIMIT_REACHED');
  });

  it('returns 404 for an inactive resource', async () => {
    h.repo.resources.get(h.room.id)!.isActive = false;
    const res = await book(h, h.users.alice, h.room);
    expect(res.status).toBe(404);
  });

  it('validates the body with VALIDATION_ERROR details', async () => {
    const res = await h
      .api()
      .post('/api/v1/bookings')
      .set('Authorization', h.as(h.users.alice))
      .send({ resourceId: 'nope', startTime: 'tomorrow', purpose: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });

  it('FR-07: a suspended user cannot book', async () => {
    h.repo.profiles.get(h.users.alice.id)!.accountStatus = 'suspended';
    const res = await book(h, h.users.alice, h.room);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('rejects an invalid token with 401', async () => {
    const res = await h.api().post('/api/v1/bookings').set('Authorization', 'Bearer forged').send({});
    expect(res.status).toBe(401);
  });
});

describe('GET /api/v1/bookings', () => {
  it('FR-26: lists only my bookings, filtered by status', async () => {
    await book(h, h.users.alice, h.room);
    await book(h, h.users.bob, h.room, { startTime: '2026-12-16T05:00:00.000Z', endTime: '2026-12-16T06:00:00.000Z' });
    const res = await h.api().get('/api/v1/bookings?status=confirmed').set('Authorization', h.as(h.users.alice));
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({ userId: h.users.alice.id, resourceName: h.room.name });
    expect(res.body).toMatchObject({ page: 1, pageSize: 20 });
  });

  it('filters by date range', async () => {
    await book(h, h.users.alice, h.room);
    const res = await h
      .api()
      .get('/api/v1/bookings?from=2026-12-16T00:00:00Z&to=2026-12-17T00:00:00Z')
      .set('Authorization', h.as(h.users.alice));
    expect(res.body.total).toBe(0);
  });

  it('requires authentication', async () => {
    expect((await h.api().get('/api/v1/bookings')).status).toBe(401);
  });
});

describe('GET /api/v1/bookings/:id', () => {
  it('owner can read their booking', async () => {
    const created = await book(h, h.users.alice, h.room);
    const res = await h.api().get(`/api/v1/bookings/${created.body.id}`).set('Authorization', h.as(h.users.alice));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: created.body.id, resourceName: h.room.name });
    expect(res.body.permissions.canCancel).toBe(true);
  });

  it('FR-29 acceptance 9: another member cannot read it', async () => {
    const created = await book(h, h.users.alice, h.room);
    const res = await h.api().get(`/api/v1/bookings/${created.body.id}`).set('Authorization', h.as(h.users.bob));
    expect(res.status).toBe(403);
  });

  it('the manager of the resource and admins can read it', async () => {
    const created = await book(h, h.users.alice, h.printer, {
      startTime: '2026-12-15T05:00:00.000Z',
      endTime: '2026-12-15T06:00:00.000Z',
    });
    for (const user of [h.users.manager, h.users.admin]) {
      const res = await h.api().get(`/api/v1/bookings/${created.body.id}`).set('Authorization', h.as(user));
      expect(res.status).toBe(200);
      expect(res.body.userDisplayName).toBe('Alice Member');
    }
  });

  it('a manager of another resource cannot read it', async () => {
    const created = await book(h, h.users.alice, h.room);
    const res = await h.api().get(`/api/v1/bookings/${created.body.id}`).set('Authorization', h.as(h.users.manager));
    expect(res.status).toBe(403);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await h
      .api()
      .get('/api/v1/bookings/00000000-0000-4000-8000-000000000000')
      .set('Authorization', h.as(h.users.alice));
    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/v1/bookings/:id', () => {
  it('FR-28: owner edits purpose and attendees', async () => {
    const created = await book(h, h.users.alice, h.room);
    const res = await h
      .api()
      .patch(`/api/v1/bookings/${created.body.id}`)
      .set('Authorization', h.as(h.users.alice))
      .send({ purpose: 'Exam revision', attendees: 3 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ purpose: 'Exam revision', attendees: 3 });
  });

  it('acceptance 9: another member cannot edit it', async () => {
    const created = await book(h, h.users.alice, h.room);
    const res = await h
      .api()
      .patch(`/api/v1/bookings/${created.body.id}`)
      .set('Authorization', h.as(h.users.bob))
      .send({ purpose: 'Hijack' });
    expect(res.status).toBe(403);
  });

  it('refuses attendees above capacity', async () => {
    const created = await book(h, h.users.alice, h.room);
    const res = await h
      .api()
      .patch(`/api/v1/bookings/${created.body.id}`)
      .set('Authorization', h.as(h.users.alice))
      .send({ attendees: 50 });
    expect(res.body.error.code).toBe('CAPACITY_EXCEEDED');
  });
});

describe('POST /api/v1/bookings/:id/cancel', () => {
  it('FR-27 acceptance 10: owner cancels and the slot is free again', async () => {
    const created = await book(h, h.users.alice, h.room);
    const res = await h
      .api()
      .post(`/api/v1/bookings/${created.body.id}/cancel`)
      .set('Authorization', h.as(h.users.alice))
      .send({});
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('cancelled');
    expect((await book(h, h.users.bob, h.room)).status).toBe(201);
  });

  it('acceptance 9: another member cannot cancel it', async () => {
    const created = await book(h, h.users.alice, h.room);
    const res = await h.api().post(`/api/v1/bookings/${created.body.id}/cancel`).set('Authorization', h.as(h.users.bob));
    expect(res.status).toBe(403);
  });

  it('FR-33: admin must give a reason, then the owner is notified and it is audited', async () => {
    const created = await book(h, h.users.alice, h.room);
    const noReason = await h
      .api()
      .post(`/api/v1/bookings/${created.body.id}/cancel`)
      .set('Authorization', h.as(h.users.admin))
      .send({});
    expect(noReason.status).toBe(400);
    const res = await h
      .api()
      .post(`/api/v1/bookings/${created.body.id}/cancel`)
      .set('Authorization', h.as(h.users.admin))
      .send({ reason: 'Room needed for exams' });
    expect(res.status).toBe(200);
    expect(res.body.decisionReason).toBe('Room needed for exams');
    expect(h.repo.notifications.some((n) => n.type === 'booking_cancelled' && n.recipientId === h.users.alice.id)).toBe(true);
    expect(h.repo.audit.some((a) => a.action === 'booking.cancelled_by_staff' && a.targetId === created.body.id)).toBe(true);
  });

  it('cannot cancel after the start time', async () => {
    const created = await book(h, h.users.alice, h.room);
    h.setNow('2026-12-15T05:05:00.000Z');
    const res = await h.api().post(`/api/v1/bookings/${created.body.id}/cancel`).set('Authorization', h.as(h.users.alice));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_TRANSITION');
  });

  it('cannot cancel twice', async () => {
    const created = await book(h, h.users.alice, h.room);
    await h.api().post(`/api/v1/bookings/${created.body.id}/cancel`).set('Authorization', h.as(h.users.alice));
    const res = await h.api().post(`/api/v1/bookings/${created.body.id}/cancel`).set('Authorization', h.as(h.users.alice));
    expect(res.status).toBe(409);
  });
});

describe('POST /api/v1/bookings/:id/check-in', () => {
  it('FR-34: owner checks in inside the window', async () => {
    const created = await book(h, h.users.alice, h.room);
    h.setNow('2026-12-15T04:55:00.000Z');
    const res = await h.api().post(`/api/v1/bookings/${created.body.id}/check-in`).set('Authorization', h.as(h.users.alice));
    expect(res.status).toBe(200);
    expect(res.body.checkedInAt).toBe('2026-12-15T04:55:00.000Z');
  });

  it('refuses too early and too late', async () => {
    const created = await book(h, h.users.alice, h.room);
    const early = await h.api().post(`/api/v1/bookings/${created.body.id}/check-in`).set('Authorization', h.as(h.users.alice));
    expect(early.status).toBe(409);
    h.setNow('2026-12-15T05:20:00.000Z');
    const late = await h.api().post(`/api/v1/bookings/${created.body.id}/check-in`).set('Authorization', h.as(h.users.alice));
    expect(late.status).toBe(409);
  });

  it('only the owner can check in', async () => {
    const created = await book(h, h.users.alice, h.room);
    h.setNow('2026-12-15T05:00:00.000Z');
    const res = await h.api().post(`/api/v1/bookings/${created.body.id}/check-in`).set('Authorization', h.as(h.users.admin));
    expect(res.status).toBe(403);
  });
});

describe('approval flow', () => {
  const printerSlot = { startTime: '2026-12-15T05:00:00.000Z', endTime: '2026-12-15T06:00:00.000Z' };

  it('FR-31 acceptance 11: the assigned manager approves and the member is notified', async () => {
    const created = await book(h, h.users.alice, h.printer, printerSlot);
    const res = await h.api().post(`/api/v1/bookings/${created.body.id}/approve`).set('Authorization', h.as(h.users.manager));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'confirmed', decidedBy: h.users.manager.id });
    expect(h.repo.notifications.some((n) => n.type === 'booking_approved' && n.recipientId === h.users.alice.id)).toBe(true);
    expect(h.repo.audit.some((a) => a.action === 'booking.approved')).toBe(true);
  });

  it('FR-32: rejection requires a reason', async () => {
    const created = await book(h, h.users.alice, h.printer, printerSlot);
    const noReason = await h
      .api()
      .post(`/api/v1/bookings/${created.body.id}/reject`)
      .set('Authorization', h.as(h.users.manager))
      .send({});
    expect(noReason.status).toBe(400);
    const res = await h
      .api()
      .post(`/api/v1/bookings/${created.body.id}/reject`)
      .set('Authorization', h.as(h.users.manager))
      .send({ reason: 'Printer reserved for a course' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'rejected', decisionReason: 'Printer reserved for a course' });
    // FR-40: the member is told about the rejection.
    expect(
      h.repo.notifications.some(
        (n) => n.type === 'booking_rejected' && n.recipientId === h.users.alice.id && n.bookingId === created.body.id,
      ),
    ).toBe(true);
  });

  it('acceptance 11: a manager cannot decide on a resource they do not manage', async () => {
    const other = h.addResource({ name: 'Lab Bench', approvalMode: 'manual' });
    const created = await book(h, h.users.alice, other);
    const res = await h.api().post(`/api/v1/bookings/${created.body.id}/approve`).set('Authorization', h.as(h.users.manager));
    expect(res.status).toBe(403);
  });

  it('a member cannot approve', async () => {
    const created = await book(h, h.users.alice, h.printer, printerSlot);
    const res = await h.api().post(`/api/v1/bookings/${created.body.id}/approve`).set('Authorization', h.as(h.users.bob));
    expect(res.status).toBe(403);
  });

  it('approving a confirmed booking is an invalid transition', async () => {
    const created = await book(h, h.users.alice, h.room);
    const res = await h.api().post(`/api/v1/bookings/${created.body.id}/approve`).set('Authorization', h.as(h.users.admin));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_TRANSITION');
  });
});

describe('GET /api/v1/manager/bookings', () => {
  it('FR-47: a manager sees pending requests on their resources only, with the booker', async () => {
    await book(h, h.users.alice, h.printer, { startTime: '2026-12-15T05:00:00.000Z', endTime: '2026-12-15T06:00:00.000Z' });
    await book(h, h.users.bob, h.room);
    const res = await h.api().get('/api/v1/manager/bookings?status=pending').set('Authorization', h.as(h.users.manager));
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({ resourceId: h.printer.id, userDisplayName: 'Alice Member' });
  });

  it('refuses a resource the manager does not manage', async () => {
    const res = await h
      .api()
      .get(`/api/v1/manager/bookings?resourceId=${h.room.id}`)
      .set('Authorization', h.as(h.users.manager));
    expect(res.status).toBe(403);
  });

  it('admins see every resource; members are refused', async () => {
    await book(h, h.users.bob, h.room);
    expect((await h.api().get('/api/v1/manager/bookings').set('Authorization', h.as(h.users.admin))).body.total).toBe(1);
    expect((await h.api().get('/api/v1/manager/bookings').set('Authorization', h.as(h.users.alice))).status).toBe(403);
  });
});
