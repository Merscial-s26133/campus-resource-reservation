import { Router } from 'express';
import type { AppDeps } from '../deps.js';
import { authenticate, requireActive, requireRole } from '../middleware/authenticate.js';
import { bookingCreateRateLimit } from '../middleware/rateLimit.js';
import { currentUser, idParam, parse } from '../lib/http.js';
import type { BookingsService } from '../services/bookings.service.js';
import {
  cancelBookingSchema,
  createBookingSchema,
  listBookingsQuery,
  managerBookingsQuery,
  rejectBookingSchema,
  updateBookingSchema,
} from './bookings.schema.js';

export function bookingsRouter(deps: AppDeps, bookings: BookingsService): Router {
  const router = Router();
  const auth = authenticate(deps);
  const createLimit = bookingCreateRateLimit(deps.disableRateLimit);

  // FR-22 .. FR-24
  router.post('/bookings', auth, requireActive, createLimit, async (req, res) => {
    const body = parse(createBookingSchema, req.body);
    res.status(201).json(await bookings.create(currentUser(req), body));
  });

  // FR-26
  router.get('/bookings', auth, async (req, res) => {
    const q = parse(listBookingsQuery, req.query);
    res.json(await bookings.listMine(currentUser(req), { ...q, statuses: q.status }));
  });

  // FR-29
  router.get('/bookings/:id', auth, async (req, res) => {
    const { id } = parse(idParam, req.params);
    res.json(await bookings.get(currentUser(req), id));
  });

  // FR-28
  router.patch('/bookings/:id', auth, requireActive, async (req, res) => {
    const { id } = parse(idParam, req.params);
    const body = parse(updateBookingSchema, req.body);
    res.json(await bookings.update(currentUser(req), id, body));
  });

  // FR-27, FR-33
  router.post('/bookings/:id/cancel', auth, requireActive, async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { reason } = parse(cancelBookingSchema, req.body ?? {});
    res.json(await bookings.cancel(currentUser(req), id, reason ?? null));
  });

  // FR-34
  router.post('/bookings/:id/check-in', auth, requireActive, async (req, res) => {
    const { id } = parse(idParam, req.params);
    res.json(await bookings.checkIn(currentUser(req), id));
  });

  // FR-31, FR-32
  router.post('/bookings/:id/approve', auth, requireActive, requireRole('manager', 'admin'), async (req, res) => {
    const { id } = parse(idParam, req.params);
    res.json(await bookings.approve(currentUser(req), id));
  });

  router.post('/bookings/:id/reject', auth, requireActive, requireRole('manager', 'admin'), async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { reason } = parse(rejectBookingSchema, req.body ?? {});
    res.json(await bookings.reject(currentUser(req), id, reason));
  });

  // FR-31, FR-47
  router.get('/manager/bookings', auth, requireRole('manager', 'admin'), async (req, res) => {
    const q = parse(managerBookingsQuery, req.query);
    res.json(await bookings.listManaged(currentUser(req), { ...q, statuses: q.status }));
  });

  return router;
}
