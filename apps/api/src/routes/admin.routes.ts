import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../deps.js';
import { ACCOUNT_STATUSES, USER_ROLES } from '../domain/types.js';
import { addDays } from '../domain/time.js';
import { authenticate, requireActive, requireRole } from '../middleware/authenticate.js';
import { currentUser, idParam, isoInstant, pagination, parse, reasonSchema, uuid } from '../lib/http.js';
import type { AdminService } from '../services/admin.service.js';

export const usersQuery = z.object({
  q: z.string().trim().max(100).optional(),
  role: z.enum(USER_ROLES).optional(),
  status: z.enum(ACCOUNT_STATUSES).optional(),
  ...pagination,
});

export const roleSchema = z.object({ role: z.enum(USER_ROLES) });
export const suspendSchema = z.object({ reason: reasonSchema });

export const statsQuery = z.object({
  from: isoInstant.optional(),
  to: isoInstant.optional(),
});

export const auditQuery = z.object({
  action: z.string().trim().max(60).optional(),
  actorId: uuid.optional(),
  targetType: z.string().trim().max(30).optional(),
  targetId: uuid.optional(),
  from: isoInstant.optional(),
  to: isoInstant.optional(),
  ...pagination,
});

export function adminRouter(deps: AppDeps, admin: AdminService): Router {
  const router = Router();
  router.use('/admin', authenticate(deps), requireActive, requireRole('admin'));

  // FR-43
  router.get('/admin/users', async (req, res) => {
    const q = parse(usersQuery, req.query);
    res.json(await admin.listUsers({ ...q, search: q.q }));
  });

  router.patch('/admin/users/:id/role', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { role } = parse(roleSchema, req.body);
    res.json(await admin.changeRole(currentUser(req), id, role));
  });

  router.post('/admin/users/:id/suspend', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { reason } = parse(suspendSchema, req.body ?? {});
    res.json(await admin.suspend(currentUser(req), id, reason));
  });

  router.post('/admin/users/:id/reactivate', async (req, res) => {
    const { id } = parse(idParam, req.params);
    res.json(await admin.reactivate(currentUser(req), id));
  });

  // FR-48
  router.get('/admin/stats', async (req, res) => {
    const q = parse(statsQuery, req.query);
    const to = q.to ?? deps.clock().toISOString();
    const from = q.from ?? addDays(new Date(to), -30).toISOString();
    res.json({ from, to, ...(await admin.stats(from, to)) });
  });

  // FR-45
  router.get('/admin/audit-log', async (req, res) => {
    const q = parse(auditQuery, req.query);
    res.json(await admin.auditLog(q));
  });

  return router;
}
