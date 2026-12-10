import { z } from 'zod';
import { BOOKING_STATUSES } from '../domain/types.js';
import { csv, isoInstant, pagination, reasonSchema, uuid } from '../lib/http.js';

/** FR-22 */
export const createBookingSchema = z.object({
  resourceId: uuid,
  startTime: isoInstant,
  endTime: isoInstant,
  purpose: z.string().trim().min(3, 'Purpose must be at least 3 characters').max(300),
  attendees: z.coerce.number().int().min(1).max(10_000).default(1),
});

/** FR-26 */
export const listBookingsQuery = z.object({
  status: csv(z.enum(BOOKING_STATUSES)).optional(),
  from: isoInstant.optional(),
  to: isoInstant.optional(),
  ...pagination,
});

/** FR-31, FR-47 */
export const managerBookingsQuery = listBookingsQuery.extend({
  resourceId: uuid.optional(),
});

/** FR-28 */
export const updateBookingSchema = z
  .object({
    purpose: z.string().trim().min(3).max(300).optional(),
    attendees: z.coerce.number().int().min(1).max(10_000).optional(),
  })
  .refine((v) => v.purpose !== undefined || v.attendees !== undefined, 'Nothing to update');

/** FR-27, FR-33: the reason is mandatory for managers and admins (checked by the state machine). */
export const cancelBookingSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

/** FR-32 */
export const rejectBookingSchema = z.object({
  reason: reasonSchema,
});
