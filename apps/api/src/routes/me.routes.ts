import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../deps.js';
import { THEMES } from '../domain/types.js';
import { authenticate, requireActive } from '../middleware/authenticate.js';
import { currentUser, parse } from '../lib/http.js';
import type { AdminService } from '../services/admin.service.js';

/** FR-05 */
export const updateMeSchema = z
  .object({
    displayName: z.string().trim().min(2).max(60).optional(),
    theme: z.enum(THEMES).optional(),
  })
  .refine((v) => v.displayName !== undefined || v.theme !== undefined, 'Nothing to update');

export function meRouter(deps: AppDeps, admin: AdminService): Router {
  const router = Router();
  const auth = authenticate(deps);

  router.get('/me', auth, async (req, res) => {
    res.json(await admin.me(currentUser(req)));
  });

  router.patch('/me', auth, requireActive, async (req, res) => {
    const body = parse(updateMeSchema, req.body);
    res.json(await admin.updateMe(currentUser(req), body));
  });

  return router;
}
