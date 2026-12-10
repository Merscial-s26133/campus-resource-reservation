// Request parsing helpers shared by the routes.
import type { Request } from 'express';
import { z } from 'zod';
import type { Profile } from '../domain/types.js';
import { errors } from './errors.js';

/** Parses a value with a Zod schema or throws 400 VALIDATION_ERROR. */
export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw errors.validation(
      'Invalid request',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return result.data;
}

/** Signed-in user set by the authenticate middleware. */
export function currentUser(req: Request): Profile {
  if (!req.user) throw errors.unauthenticated();
  return req.user;
}

// Common schemas ------------------------------------------------------------

export const uuid = z.uuid({ message: 'Must be a valid id' });
export const idParam = z.object({ id: uuid });

/** ISO 8601 instant with an explicit offset; normalized to UTC "Z". */
export const isoInstant = z.iso
  .datetime({ offset: true, message: 'Must be an ISO 8601 date-time' })
  .transform((v) => new Date(v).toISOString());

export const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

export const reasonSchema = z.string().trim().min(3, 'A reason of at least 3 characters is required').max(500);

/** Comma-separated list in a query string. */
export function csv<T extends z.ZodType>(item: T) {
  return z.preprocess(
    (v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v),
    z.array(item),
  );
}
