import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../deps.js';
import { authenticate } from '../middleware/authenticate.js';
import { currentUser, idParam, pagination, parse } from '../lib/http.js';
import type { NotificationsService } from '../services/notifications.service.js';

export const notificationsQuery = z.object({
  unreadOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  ...pagination,
});

export function notificationsRouter(deps: AppDeps, notifications: NotificationsService): Router {
  const router = Router();
  const auth = authenticate(deps);

  // FR-39
  router.get('/notifications', auth, async (req, res) => {
    const q = parse(notificationsQuery, req.query);
    res.json(await notifications.list(currentUser(req).id, q));
  });

  // FR-42. Marking as read is allowed for suspended accounts too (own data only).
  router.post('/notifications/read-all', auth, async (req, res) => {
    res.json(await notifications.markAllRead(currentUser(req).id));
  });

  router.post('/notifications/:id/read', auth, async (req, res) => {
    const { id } = parse(idParam, req.params);
    res.json(await notifications.markRead(currentUser(req).id, id));
  });

  return router;
}
