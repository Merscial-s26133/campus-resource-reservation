// Booking validation rules (FR-23, FR-24, FR-28, FR-34).
import type { BookingRules, BookingStatus, OpeningWindow, TimePeriod } from './types.js';
import type { Interval } from './intervals.js';
import { isWithinOpeningHours, overlapsAny } from './availability.js';
import { addDays, addMinutes, localParts, minutesBetween } from './time.js';

export type BookingRuleError =
  | 'RESOURCE_INACTIVE'
  | 'PAST_START'
  | 'NOT_ON_SLOT_GRID'
  | 'INVALID_DURATION'
  | 'TOO_FAR_IN_ADVANCE'
  | 'CAPACITY_EXCEEDED'
  | 'OUTSIDE_OPENING_HOURS'
  | 'BLACKOUT_PERIOD'
  | 'BOOKING_LIMIT_REACHED';

export interface BookingRequest {
  start: Date;
  end: Date;
  attendees: number;
}

export interface BookingContext {
  resource: BookingRules & { isActive: boolean; capacity: number };
  openingHours: OpeningWindow[];
  blackouts: TimePeriod[];
  activeBookingsCount: number;
  maxActiveBookings: number;
  now: Date;
  timeZone: string;
}

/** Start and end fall on the resource slot grid, in campus local time. */
export function isOnSlotGrid(instant: Date, slotMinutes: number, timeZone: string): boolean {
  const local = localParts(instant, timeZone);
  return local.seconds === 0 && local.milliseconds === 0 && local.minutes % slotMinutes === 0;
}

export function isDurationAllowed(period: Interval, rules: BookingRules): boolean {
  const minutes = minutesBetween(period.start, period.end);
  return minutes >= rules.minDurationMinutes && minutes <= rules.maxDurationMinutes;
}

export function isWithinAdvanceWindow(start: Date, now: Date, maxAdvanceDays: number): boolean {
  return start <= addDays(now, maxAdvanceDays);
}

/**
 * FR-23: returns the first rule the request breaks, or null when it is valid.
 * Overlap with other bookings is NOT checked here: the database exclusion
 * constraint is the single source of truth (FR-21).
 */
export function validateBooking(request: BookingRequest, ctx: BookingContext): BookingRuleError | null {
  const { resource, now, timeZone } = ctx;
  const period: Interval = { start: request.start, end: request.end };

  if (!resource.isActive) return 'RESOURCE_INACTIVE';
  if (request.end <= request.start) return 'INVALID_DURATION';
  if (request.start <= now) return 'PAST_START';
  if (
    !isOnSlotGrid(request.start, resource.slotMinutes, timeZone) ||
    !isOnSlotGrid(request.end, resource.slotMinutes, timeZone)
  ) {
    return 'NOT_ON_SLOT_GRID';
  }
  if (!isDurationAllowed(period, resource)) return 'INVALID_DURATION';
  if (!isWithinAdvanceWindow(request.start, now, resource.maxAdvanceDays)) return 'TOO_FAR_IN_ADVANCE';
  if (request.attendees > resource.capacity) return 'CAPACITY_EXCEEDED';
  if (!isWithinOpeningHours(period, ctx.openingHours, timeZone)) return 'OUTSIDE_OPENING_HOURS';
  if (overlapsAny(period, ctx.blackouts)) return 'BLACKOUT_PERIOD';
  if (ctx.activeBookingsCount >= ctx.maxActiveBookings) return 'BOOKING_LIMIT_REACHED';
  return null;
}

/** FR-24: initial status from the resource approval mode. */
export function initialStatus(approvalMode: BookingRules['approvalMode']): BookingStatus {
  return approvalMode === 'auto' ? 'confirmed' : 'pending';
}

export const CHECKIN_OPENS_BEFORE_MINUTES = 10;

export type CheckInError = 'NOT_CONFIRMED' | 'ALREADY_CHECKED_IN' | 'TOO_EARLY' | 'TOO_LATE';

/** FR-34: check-in is open from 10 minutes before start to start + grace. */
export function checkInError(
  booking: { status: BookingStatus; startTime: string; checkedInAt: string | null },
  now: Date,
  graceMinutes: number,
): CheckInError | null {
  if (booking.status !== 'confirmed') return 'NOT_CONFIRMED';
  if (booking.checkedInAt) return 'ALREADY_CHECKED_IN';
  const start = new Date(booking.startTime);
  if (now < addMinutes(start, -CHECKIN_OPENS_BEFORE_MINUTES)) return 'TOO_EARLY';
  if (now > addMinutes(start, graceMinutes)) return 'TOO_LATE';
  return null;
}

/** FR-28: purpose and attendees can change only on a future active booking. */
export function canEditBooking(
  booking: { status: BookingStatus; startTime: string },
  now: Date,
): boolean {
  return (booking.status === 'pending' || booking.status === 'confirmed') && new Date(booking.startTime) > now;
}
