// Rate limiting (section 9.4): all routes, stricter on booking creation.
import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';

const passThrough: RequestHandler = (_req, _res, next) => next();

function limiter(windowMs: number, limit: number, message: string): RequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'RATE_LIMITED', message, details: [] } });
    },
  });
}

export function globalRateLimit(disabled = false): RequestHandler {
  return disabled ? passThrough : limiter(15 * 60_000, 600, 'Too many requests. Please slow down.');
}

export function bookingCreateRateLimit(disabled = false): RequestHandler {
  return disabled ? passThrough : limiter(10 * 60_000, 30, 'Too many booking attempts. Please wait a few minutes.');
}

export function uploadRateLimit(disabled = false): RequestHandler {
  return disabled ? passThrough : limiter(10 * 60_000, 30, 'Too many uploads. Please wait a few minutes.');
}
