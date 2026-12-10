// Slot grid for the booking form (section 6.2 item 5): busy and closed slots
// are disabled, and the rules of FR-23 are checked live. The API remains the
// authority; this only gives early feedback.
import type { Availability, ResourceDetail } from './types';
import { localToUtc, timeToMinutes, weekdayOf } from './time';

export type SlotState = 'free' | 'busy' | 'blackout' | 'closed' | 'past' | 'too-far';

export interface Slot {
  /** Minutes since local midnight. */
  minutes: number;
  start: Date;
  end: Date;
  state: SlotState;
}

const overlaps = (aStart: Date, aEnd: Date, bStart: Date, bEnd: Date) => aStart < bEnd && bStart < aEnd;

const within = (start: Date, end: Date, periods: { startTime: string; endTime: string }[]) =>
  periods.some((p) => new Date(p.startTime) <= start && new Date(p.endTime) >= end);

const hits = (start: Date, end: Date, periods: { startTime: string; endTime: string }[]) =>
  periods.some((p) => overlaps(start, end, new Date(p.startTime), new Date(p.endTime)));

/** Slots of one local day, from the earliest opening to the latest closing. */
export function buildDaySlots(
  date: string,
  resource: Pick<ResourceDetail, 'slotMinutes' | 'openingHours' | 'maxAdvanceDays'>,
  availability: Pick<Availability, 'open' | 'busy' | 'blackouts'> | undefined,
  now: Date,
  tz: string,
): Slot[] {
  const windows = resource.openingHours.filter((w) => w.weekday === weekdayOf(date));
  if (windows.length === 0) return [];
  const first = Math.min(...windows.map((w) => timeToMinutes(w.opensAt)));
  const last = Math.max(...windows.map((w) => timeToMinutes(w.closesAt)));
  const step = resource.slotMinutes;
  const limit = new Date(now.getTime() + resource.maxAdvanceDays * 86_400_000);
  const slots: Slot[] = [];
  for (let m = Math.ceil(first / step) * step; m + step <= last; m += step) {
    const start = localToUtc(date, m, tz);
    const end = localToUtc(date, m + step, tz);
    let state: SlotState = 'free';
    if (!availability || !within(start, end, availability.open)) state = 'closed';
    else if (hits(start, end, availability.blackouts)) state = 'blackout';
    else if (hits(start, end, availability.busy)) state = 'busy';
    else if (start <= now) state = 'past';
    else if (start > limit) state = 'too-far';
    slots.push({ minutes: m, start, end, state });
  }
  return slots;
}

/** Live check of a contiguous selection of slots (FR-23). */
export function selectionProblem(
  slots: Slot[],
  attendees: number,
  resource: Pick<ResourceDetail, 'minDurationMinutes' | 'maxDurationMinutes' | 'capacity'>,
): string | null {
  if (slots.length === 0) return 'Choose a start and an end slot.';
  const blocked = slots.find((s) => s.state !== 'free');
  if (blocked) {
    const reasons: Record<SlotState, string> = {
      free: '',
      busy: 'Part of this period is already booked.',
      blackout: 'The resource is unavailable during part of this period.',
      closed: 'The period must be entirely inside opening hours.',
      past: 'The booking must start in the future.',
      'too-far': 'This resource cannot be booked that far in advance.',
    };
    return reasons[blocked.state];
  }
  const firstSlot = slots[0]!;
  const lastSlot = slots[slots.length - 1]!;
  const minutes = (lastSlot.end.getTime() - firstSlot.start.getTime()) / 60_000;
  if (minutes < resource.minDurationMinutes) {
    return `Minimum duration is ${resource.minDurationMinutes} minutes.`;
  }
  if (minutes > resource.maxDurationMinutes) {
    return `Maximum duration is ${resource.maxDurationMinutes} minutes.`;
  }
  if (!Number.isInteger(attendees) || attendees < 1) return 'At least one attendee is required.';
  if (attendees > resource.capacity) return `Capacity is ${resource.capacity} people.`;
  return null;
}

/** Slots between two indexes (inclusive), in order. */
export function selectRange(slots: Slot[], a: number, b: number): Slot[] {
  const [from, to] = a <= b ? [a, b] : [b, a];
  return slots.slice(from, to + 1);
}
