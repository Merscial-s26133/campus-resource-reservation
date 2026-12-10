// Availability computation (FR-16, FR-25, FR-30).
import type { OpeningWindow, TimePeriod } from './types.js';
import {
  type Interval,
  clipIntervals,
  covers,
  mergeIntervals,
  overlaps,
  subtractIntervals,
  toInterval,
  toPeriod,
} from './intervals.js';
import { addDaysToDate, localParts, timeToMinutes, weekdayOfDate, zonedToUtc } from './time.js';

/**
 * Concrete opening intervals (UTC) between two instants, built from weekly
 * windows evaluated in the campus time zone. Handles daylight saving changes
 * because every local wall-clock time is converted separately.
 */
export function openingIntervals(
  from: Date,
  to: Date,
  windows: OpeningWindow[],
  timeZone: string,
): Interval[] {
  if (to <= from || windows.length === 0) return [];
  const firstDate = addDaysToDate(localParts(from, timeZone).date, -1);
  const lastDate = localParts(to, timeZone).date;
  const result: Interval[] = [];
  for (let date = firstDate; date <= lastDate; date = addDaysToDate(date, 1)) {
    const weekday = weekdayOfDate(date);
    for (const w of windows) {
      if (w.weekday !== weekday) continue;
      result.push({
        start: zonedToUtc(date, timeToMinutes(w.opensAt), timeZone),
        end: zonedToUtc(date, timeToMinutes(w.closesAt), timeZone),
      });
    }
  }
  return mergeIntervals(clipIntervals(result, { start: from, end: to }));
}

/** FR-16: the whole period lies inside opening hours. */
export function isWithinOpeningHours(
  period: Interval,
  windows: OpeningWindow[],
  timeZone: string,
): boolean {
  return covers(openingIntervals(period.start, period.end, windows, timeZone), period);
}

export function overlapsAny(period: Interval, others: TimePeriod[]): boolean {
  return others.some((o) => overlaps(period, toInterval(o)));
}

export interface AvailabilityInput {
  from: Date;
  to: Date;
  windows: OpeningWindow[];
  blackouts: TimePeriod[];
  busy: TimePeriod[];
  timeZone: string;
}

export interface Availability {
  from: string;
  to: string;
  timezone: string;
  open: TimePeriod[];
  busy: TimePeriod[];
  blackouts: TimePeriod[];
  free: TimePeriod[];
}

/**
 * FR-25: free and busy periods for a resource. Busy periods carry no identity
 * or purpose (FR-30).
 */
export function computeAvailability(input: AvailabilityInput): Availability {
  const window = { start: input.from, end: input.to };
  const open = openingIntervals(input.from, input.to, input.windows, input.timeZone);
  const busy = mergeIntervals(clipIntervals(input.busy.map(toInterval), window));
  const blackouts = mergeIntervals(clipIntervals(input.blackouts.map(toInterval), window));
  const free = subtractIntervals(open, [...busy, ...blackouts]);
  return {
    from: input.from.toISOString(),
    to: input.to.toISOString(),
    timezone: input.timeZone,
    open: open.map(toPeriod),
    busy: busy.map(toPeriod),
    blackouts: blackouts.map(toPeriod),
    free: free.map(toPeriod),
  };
}

/** FR-10: the resource can take a booking for the whole period. */
export function isPeriodAvailable(
  period: Interval,
  windows: OpeningWindow[],
  blackouts: TimePeriod[],
  busy: TimePeriod[],
  timeZone: string,
): boolean {
  return (
    isWithinOpeningHours(period, windows, timeZone) &&
    !overlapsAny(period, blackouts) &&
    !overlapsAny(period, busy)
  );
}
