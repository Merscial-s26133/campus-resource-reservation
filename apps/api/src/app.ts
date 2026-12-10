// Express application factory. All dependencies are injected so the same app
// runs in production (Supabase) and in tests (in-memory repository).
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppDeps } from './deps.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { globalRateLimit } from './middleware/rateLimit.js';
import { adminRouter } from './routes/admin.routes.js';
import { bookingsRouter } from './routes/bookings.routes.js';
import { categoriesRouter } from './routes/categories.routes.js';
import { meRouter } from './routes/me.routes.js';
import { notificationsRouter } from './routes/notifications.routes.js';
import { resourcesRouter } from './routes/resources.routes.js';
import { AdminService } from './services/admin.service.js';
import { AuditService } from './services/audit.service.js';
import { BookingsService } from './services/bookings.service.js';
import { CategoriesService } from './services/categories.service.js';
import { NotificationsService } from './services/notifications.service.js';
import { ResourcesService } from './services/resources.service.js';

export function createApp(deps: AppDeps): Express {
  const app = express();

  // Render terminates TLS in front of the service.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        // Same-origin and non-browser requests have no Origin header.
        if (!origin || deps.config.frontendOrigins.includes(origin.replace(/\/$/, ''))) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Authorization', 'Content-Type'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  // Section 8.1: liveness check used by Render and by the frontend cold-start banner.
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', time: deps.clock().toISOString() });
  });

  app.use(globalRateLimit(deps.disableRateLimit));

  if (deps.config.nodeEnv !== 'test') {
    app.use((req, res, next) => {
      const started = Date.now();
      res.on('finish', () => {
        deps.logger.info('request', {
          method: req.method,
          path: req.path,
          status: res.statusCode,
          ms: Date.now() - started,
        });
      });
      next();
    });
  }

  const audit = new AuditService(deps);
  const notifications = new NotificationsService(deps);
  const bookings = new BookingsService(deps, notifications, audit);
  const resources = new ResourcesService(deps, audit);
  const categories = new CategoriesService(deps, audit);
  const admin = new AdminService(deps, audit);

  const api = express.Router();
  api.use(meRouter(deps, admin));
  api.use(categoriesRouter(deps, categories));
  api.use(resourcesRouter(deps, resources));
  api.use(bookingsRouter(deps, bookings));
  api.use(notificationsRouter(deps, notifications));
  api.use(adminRouter(deps, admin));
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler(deps.logger));
  return app;
}
