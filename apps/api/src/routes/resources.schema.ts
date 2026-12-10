import { z } from 'zod';
import { APPROVAL_MODES } from '../domain/types.js';
import { isoInstant, pagination, reasonSchema, uuid } from '../lib/http.js';

const timeOfDay = z
  .string()
  .regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, 'Use HH:mm (00:00 to 24:00)');

export const openingWindowSchema = z.object({
  weekday: z.coerce.number().int().min(0).max(6),
  opensAt: timeOfDay,
  closesAt: timeOfDay,
});

/** FR-16 */
export const openingHoursSchema = z.object({
  openingHours: z.array(openingWindowSchema).max(50),
});

const slotMinutes = z.union([z.literal(15), z.literal(30), z.literal(60)]);

const resourceFields = {
  categoryId: uuid,
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(2000),
  location: z.string().trim().min(1).max(200),
  capacity: z.coerce.number().int().min(1).max(10_000),
  approvalMode: z.enum(APPROVAL_MODES),
  slotMinutes,
  minDurationMinutes: z.coerce.number().int().min(1).max(24 * 60),
  maxDurationMinutes: z.coerce.number().int().min(1).max(7 * 24 * 60),
  maxAdvanceDays: z.coerce.number().int().min(1).max(365),
};

const durationsConsistent = (v: { minDurationMinutes?: number; maxDurationMinutes?: number }) =>
  v.minDurationMinutes === undefined ||
  v.maxDurationMinutes === undefined ||
  v.maxDurationMinutes >= v.minDurationMinutes;

/** FR-14, FR-15 */
export const createResourceSchema = z
  .object({
    ...resourceFields,
    description: resourceFields.description.default(''),
    approvalMode: resourceFields.approvalMode.default('auto'),
    slotMinutes: slotMinutes.default(30),
    minDurationMinutes: resourceFields.minDurationMinutes.default(30),
    maxDurationMinutes: resourceFields.maxDurationMinutes.default(240),
    maxAdvanceDays: resourceFields.maxAdvanceDays.default(30),
    openingHours: z.array(openingWindowSchema).max(50).optional(),
  })
  .refine(durationsConsistent, { message: 'Maximum duration must be at least the minimum duration', path: ['maxDurationMinutes'] });

/** FR-15 */
export const updateResourceSchema = z
  .object({
    categoryId: resourceFields.categoryId.optional(),
    name: resourceFields.name.optional(),
    description: resourceFields.description.optional(),
    location: resourceFields.location.optional(),
    capacity: resourceFields.capacity.optional(),
    approvalMode: resourceFields.approvalMode.optional(),
    slotMinutes: slotMinutes.optional(),
    minDurationMinutes: resourceFields.minDurationMinutes.optional(),
    maxDurationMinutes: resourceFields.maxDurationMinutes.optional(),
    maxAdvanceDays: resourceFields.maxAdvanceDays.optional(),
    isActive: z.boolean().optional(),
  })
  .refine(durationsConsistent, { message: 'Maximum duration must be at least the minimum duration', path: ['maxDurationMinutes'] })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update');

const booleanFlag = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

/** FR-09, FR-10, FR-11 */
export const listResourcesQuery = z
  .object({
    q: z.string().trim().max(100).optional(),
    categoryId: uuid.optional(),
    minCapacity: z.coerce.number().int().min(1).optional(),
    availableFrom: isoInstant.optional(),
    availableTo: isoInstant.optional(),
    includeInactive: booleanFlag.optional(),
    ...pagination,
  })
  .refine((v) => !!v.availableFrom === !!v.availableTo, 'Give both availableFrom and availableTo')
  .refine(
    (v) => !v.availableFrom || !v.availableTo || new Date(v.availableTo) > new Date(v.availableFrom),
    'availableTo must be after availableFrom',
  );

/** FR-25 */
export const availabilityQuery = z.object({
  from: isoInstant,
  to: isoInstant,
});

/** FR-17 */
export const blackoutSchema = z
  .object({
    startTime: isoInstant,
    endTime: isoInstant,
    reason: reasonSchema,
  })
  .refine((v) => new Date(v.endTime) > new Date(v.startTime), { message: 'End must be after start', path: ['endTime'] });

export const blackoutQuery = z.object({
  confirm: booleanFlag.optional(),
});

export const blackoutListQuery = z.object({
  from: isoInstant.optional(),
  to: isoInstant.optional(),
});

export const imageParams = z.object({ id: uuid, imageId: uuid });
export const blackoutParams = z.object({ id: uuid, blackoutId: uuid });
export const managerParams = z.object({ id: uuid, userId: uuid });
