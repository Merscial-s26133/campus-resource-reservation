// Consistent error body (section 10.2). Stack traces never leave the server.
import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import type { Logger } from '../deps.js';
import { AppError, PG, errors, isDbError } from '../lib/errors.js';

export const notFoundHandler: RequestHandler = (_req, _res) => {
  throw errors.notFound('Route');
};

function toAppError(error: unknown): AppError | null {
  if (error instanceof AppError) return error;
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Each photo must be at most 5 MB.');
    }
    return errors.validation(`Upload problem: ${error.message}`);
  }
  if (isDbError(error, PG.EXCLUSION_VIOLATION)) return errors.overlap();
  if (typeof error === 'object' && error !== null && 'type' in error) {
    const type = (error as { type?: string }).type;
    if (type === 'entity.parse.failed') return errors.validation('The request body is not valid JSON');
    if (type === 'entity.too.large') return new AppError(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large');
  }
  return null;
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error, req, res, _next) => {
    const appError = toAppError(error);
    if (appError) {
      res.status(appError.status).json({
        error: { code: appError.code, message: appError.message, details: appError.details },
      });
      return;
    }
    logger.error('Unhandled error', {
      method: req.method,
      path: req.path,
      name: error instanceof Error ? error.name : typeof error,
      message: error instanceof Error ? error.message : String(error),
      code: isDbError(error) ? error.code : undefined,
    });
    res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.', details: [] },
    });
  };
}
