// Error model (spec section 10.2). Every error leaves the API as
// { "error": { "code", "message", "details" } }.

/** Stable error codes. The first group is defined by the specification. */
export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'ACCOUNT_SUSPENDED',
  'NOT_FOUND',
  'BOOKING_OVERLAP',
  'OUTSIDE_OPENING_HOURS',
  'BLACKOUT_PERIOD',
  'INVALID_DURATION',
  'NOT_ON_SLOT_GRID',
  'TOO_FAR_IN_ADVANCE',
  'PAST_START',
  'CAPACITY_EXCEEDED',
  'BOOKING_LIMIT_REACHED',
  'INVALID_TRANSITION',
  'CATEGORY_IN_USE',
  // Additional codes for cases the specification does not name.
  'BLACKOUT_CONFLICT',
  'CATEGORY_EXISTS',
  'IMAGE_LIMIT_REACHED',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details: unknown[] = [],
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const errors = {
  validation: (message = 'Invalid request', details: unknown[] = []) =>
    new AppError(400, 'VALIDATION_ERROR', message, details),
  unauthenticated: (message = 'Sign in to continue') => new AppError(401, 'UNAUTHENTICATED', message),
  forbidden: (message = 'You are not allowed to do this') => new AppError(403, 'FORBIDDEN', message),
  suspended: () => new AppError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended'),
  notFound: (what = 'Resource') => new AppError(404, 'NOT_FOUND', `${what} not found`),
  invalidTransition: (message: string) => new AppError(409, 'INVALID_TRANSITION', message),
  overlap: () =>
    new AppError(409, 'BOOKING_OVERLAP', 'This time slot was just taken. Please choose another one.'),
};

/** HTTP status and message for each booking rule error (FR-23). */
export const BOOKING_RULE_ERRORS: Record<string, { status: number; code: ErrorCode; message: string }> = {
  RESOURCE_INACTIVE: { status: 404, code: 'NOT_FOUND', message: 'Resource not found' },
  PAST_START: { status: 400, code: 'PAST_START', message: 'The booking must start in the future.' },
  NOT_ON_SLOT_GRID: {
    status: 400,
    code: 'NOT_ON_SLOT_GRID',
    message: 'Start and end must be aligned to the resource time slots.',
  },
  INVALID_DURATION: {
    status: 400,
    code: 'INVALID_DURATION',
    message: 'The duration is outside the allowed minimum and maximum.',
  },
  TOO_FAR_IN_ADVANCE: {
    status: 400,
    code: 'TOO_FAR_IN_ADVANCE',
    message: 'This resource cannot be booked that far in advance.',
  },
  CAPACITY_EXCEEDED: {
    status: 400,
    code: 'CAPACITY_EXCEEDED',
    message: 'The number of attendees exceeds the resource capacity.',
  },
  OUTSIDE_OPENING_HOURS: {
    status: 400,
    code: 'OUTSIDE_OPENING_HOURS',
    message: 'The booking must be entirely inside opening hours.',
  },
  BLACKOUT_PERIOD: {
    status: 409,
    code: 'BLACKOUT_PERIOD',
    message: 'The resource is unavailable (blackout) during this period.',
  },
  BOOKING_LIMIT_REACHED: {
    status: 409,
    code: 'BOOKING_LIMIT_REACHED',
    message: 'You already have the maximum number of active bookings.',
  },
};

export function bookingRuleError(rule: string): AppError {
  const mapped = BOOKING_RULE_ERRORS[rule];
  if (!mapped) return errors.validation(rule);
  return new AppError(mapped.status, mapped.code, mapped.message);
}

/** Database error with its PostgreSQL SQLSTATE code. */
export class DbError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'DbError';
  }
}

export const PG = {
  EXCLUSION_VIOLATION: '23P01',
  UNIQUE_VIOLATION: '23505',
  FOREIGN_KEY_VIOLATION: '23503',
  CHECK_VIOLATION: '23514',
} as const;

export function isDbError(error: unknown, code?: string): error is DbError {
  return error instanceof DbError && (code === undefined || error.code === code);
}
