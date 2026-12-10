import { Router } from 'express';
import multer from 'multer';
import type { AppDeps } from '../deps.js';
import { MAX_IMAGE_BYTES } from '../domain/images.js';
import {
  authenticate,
  optionalAuthenticate,
  requireActive,
  requireResourceManager,
  requireRole,
} from '../middleware/authenticate.js';
import { uploadRateLimit } from '../middleware/rateLimit.js';
import { currentUser, idParam, parse } from '../lib/http.js';
import type { ResourcesService } from '../services/resources.service.js';
import {
  availabilityQuery,
  blackoutListQuery,
  blackoutParams,
  blackoutQuery,
  blackoutSchema,
  createResourceSchema,
  imageParams,
  listResourcesQuery,
  managerParams,
  openingHoursSchema,
  updateResourceSchema,
} from './resources.schema.js';

export function resourcesRouter(deps: AppDeps, resources: ResourcesService): Router {
  const router = Router();
  const auth = authenticate(deps);
  const optionalAuth = optionalAuthenticate(deps);
  const manager = requireResourceManager(deps);
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 5 },
  });
  const uploadLimit = uploadRateLimit(deps.disableRateLimit);

  // FR-08 .. FR-11
  router.get('/resources', optionalAuth, async (req, res) => {
    const q = parse(listResourcesQuery, req.query);
    res.json(await resources.list({ ...q, search: q.q }, req.user));
  });

  // FR-12
  router.get('/resources/:id', optionalAuth, async (req, res) => {
    const { id } = parse(idParam, req.params);
    res.json(await resources.get(id, req.user));
  });

  // FR-14
  router.post('/resources', auth, requireActive, requireRole('admin'), async (req, res) => {
    const body = parse(createResourceSchema, req.body);
    res.status(201).json(await resources.create(currentUser(req), body));
  });

  // FR-15
  router.patch('/resources/:id', auth, requireActive, manager, async (req, res) => {
    const { id } = parse(idParam, req.params);
    const body = parse(updateResourceSchema, req.body);
    res.json(await resources.update(currentUser(req), id, body));
  });

  // FR-13
  router.post('/resources/:id/deactivate', auth, requireActive, requireRole('admin'), async (req, res) => {
    const { id } = parse(idParam, req.params);
    res.json(await resources.deactivate(currentUser(req), id));
  });

  // FR-18
  router.post(
    '/resources/:id/images',
    auth,
    requireActive,
    manager,
    uploadLimit,
    upload.single('image'),
    async (req, res) => {
      const { id } = parse(idParam, req.params);
      res.status(201).json(await resources.addImage(currentUser(req), id, req.file));
    },
  );

  router.delete('/resources/:id/images/:imageId', auth, requireActive, manager, async (req, res) => {
    const { id, imageId } = parse(imageParams, req.params);
    await resources.removeImage(currentUser(req), id, imageId);
    res.status(204).end();
  });

  // FR-16
  router.put('/resources/:id/opening-hours', auth, requireActive, manager, async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { openingHours } = parse(openingHoursSchema, req.body);
    res.json({ openingHours: await resources.replaceOpeningHours(currentUser(req), id, openingHours) });
  });

  // FR-17
  router.get('/resources/:id/blackouts', optionalAuth, async (req, res) => {
    const { id } = parse(idParam, req.params);
    const range = parse(blackoutListQuery, req.query);
    res.json({ items: await resources.listBlackouts(id, range, req.user) });
  });

  router.post('/resources/:id/blackouts', auth, requireActive, manager, async (req, res) => {
    const { id } = parse(idParam, req.params);
    const body = parse(blackoutSchema, req.body);
    const { confirm } = parse(blackoutQuery, req.query);
    res.status(201).json(await resources.createBlackout(currentUser(req), id, body, confirm ?? false));
  });

  router.delete('/resources/:id/blackouts/:blackoutId', auth, requireActive, manager, async (req, res) => {
    const { id, blackoutId } = parse(blackoutParams, req.params);
    await resources.deleteBlackout(currentUser(req), id, blackoutId);
    res.status(204).end();
  });

  // FR-20
  router.put('/resources/:id/managers/:userId', auth, requireActive, requireRole('admin'), async (req, res) => {
    const { id, userId } = parse(managerParams, req.params);
    res.json({ managers: await resources.assignManager(currentUser(req), id, userId) });
  });

  router.delete('/resources/:id/managers/:userId', auth, requireActive, requireRole('admin'), async (req, res) => {
    const { id, userId } = parse(managerParams, req.params);
    res.json({ managers: await resources.removeManager(currentUser(req), id, userId) });
  });

  // FR-25, FR-30
  router.get('/resources/:id/availability', optionalAuth, async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { from, to } = parse(availabilityQuery, req.query);
    res.json(await resources.availability(id, new Date(from), new Date(to), req.user));
  });

  return router;
}
