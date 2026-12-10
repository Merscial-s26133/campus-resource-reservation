import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../deps.js';
import { authenticate, requireActive, requireRole } from '../middleware/authenticate.js';
import { currentUser, idParam, parse } from '../lib/http.js';
import type { CategoriesService } from '../services/categories.service.js';

export const categorySchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
});

export function categoriesRouter(deps: AppDeps, categories: CategoriesService): Router {
  const router = Router();
  const adminOnly = [authenticate(deps), requireActive, requireRole('admin')];

  router.get('/categories', async (_req, res) => {
    res.json({ items: await categories.list() });
  });

  router.post('/categories', ...adminOnly, async (req, res) => {
    const { name } = parse(categorySchema, req.body);
    res.status(201).json(await categories.create(currentUser(req), name));
  });

  router.patch('/categories/:id', ...adminOnly, async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { name } = parse(categorySchema, req.body);
    res.json(await categories.rename(currentUser(req), id, name));
  });

  router.delete('/categories/:id', ...adminOnly, async (req, res) => {
    const { id } = parse(idParam, req.params);
    await categories.remove(currentUser(req), id);
    res.status(204).end();
  });

  return router;
}
