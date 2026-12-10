// Middleware chain (section 9.2):
// authenticate -> requireActive -> requireRole(...) -> requireResourceManager(...)
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { AppDeps } from '../deps.js';
import type { UserRole } from '../domain/types.js';
import { errors } from '../lib/errors.js';

function bearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null;
  return token.trim();
}

async function resolveUser(deps: AppDeps, token: string) {
  const verified = await deps.auth.verifyAccessToken(token);
  if (!verified) return null;
  return deps.repo.getProfile(verified.id);
}

/** FR-03, section 9.1: verifies the JWT and loads the profile. */
export function authenticate(deps: AppDeps): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const token = bearerToken(req);
    if (!token) throw errors.unauthenticated();
    const profile = await resolveUser(deps, token);
    if (!profile) throw errors.unauthenticated('Your session is invalid or has expired');
    req.user = profile;
    next();
  };
}

/** Public routes: attaches the user when a valid token is present. */
export function optionalAuthenticate(deps: AppDeps): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const token = bearerToken(req);
    if (token) {
      const profile = await resolveUser(deps, token);
      if (profile) req.user = profile;
    }
    next();
  };
}

/** FR-07: suspended accounts cannot perform write actions. */
export const requireActive: RequestHandler = (req, _res, next) => {
  if (!req.user) throw errors.unauthenticated();
  if (req.user.accountStatus !== 'active') throw errors.suspended();
  next();
};

/** FR-06: role check. */
export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw errors.unauthenticated();
    if (!roles.includes(req.user.role)) throw errors.forbidden();
    next();
  };
}

/** Managers must be assigned to the resource in the path; admins pass. */
export function requireResourceManager(deps: AppDeps, param = 'id'): RequestHandler {
  return async (req, _res, next) => {
    const user = req.user;
    if (!user) throw errors.unauthenticated();
    if (user.role === 'admin') return next();
    const resourceId = req.params[param];
    if (user.role !== 'manager' || typeof resourceId !== 'string') throw errors.forbidden();
    const assigned = await deps.repo.isManager(resourceId, user.id);
    if (!assigned) throw errors.forbidden('You do not manage this resource');
    next();
  };
}
