// Time zone helpers. All instants are UTC Date objects; local values are
// evaluated in the campus time zone (spec section 3, CAMPUS_TIMEZONE).
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

export const MINUTES_PER_DAY = 24 * 60;
export const MS_PER_MINUTE = 60_000;

export interface LocalParts {
  /** Local calendar date, "yyyy-MM-dd". */
  date: string;
  /** 0 = Sunday ... 6 = Saturday. */
  weekday: number;
  /** Minutes since local midnight. */
  minutes: number;
  seconds: number;
  milliseconds: number;
}

/** Local calendar parts of an instant in a time zone. */
export function localParts(instant: Date, timeZone: string): LocalParts {
  const text = formatInTimeZone(instant, timeZone, 'yyyy-MM-dd HH mm ss i');
  const [date = '', hh = '0', mm = '0', ss = '0', isoDay = '7'] = text.split(' ');
  return {
    date,
    weekday: Number(isoDay) % 7,
    minutes: Number(hh) * 60 + Number(mm),
    seconds: Number(ss),
    milliseconds: instant.getUTCMilliseconds(),
  };
}

/** Adds whole days to a "yyyy-MM-dd" calendar date. */
export function addDaysToDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Weekday (0 = Sunday) of a "yyyy-MM-dd" calendar date. */
export function weekdayOfDate(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** UTC instant of a local wall-clock time. minutes may be 1440 (end of day). */
export function zonedToUtc(date: string, minutes: number, timeZone: string): Date {
  if (minutes >= MINUTES_PER_DAY) {
    return zonedToUtc(addDaysToDate(date, 1), minutes - MINUTES_PER_DAY, timeZone);
  }
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return fromZonedTime(`${date}T${hh}:${mm}:00`, timeZone);
}

/** Parses "HH:mm" or "HH:mm:ss" into minutes since midnight. "24:00" gives 1440. */
export function timeToMinutes(value: string): number {
  const [hh = '0', mm = '0'] = value.split(':');
  return Number(hh) * 60 + Number(mm);
}

/** Formats minutes since midnight as "HH:mm". */
export function minutesToTime(minutes: number): string {
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** True when the string is a valid IANA time zone name. */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function addMinutes(instant: Date, minutes: number): Date {
  return new Date(instant.getTime() + minutes * MS_PER_MINUTE);
}

export function addDays(instant: Date, days: number): Date {
  return new Date(instant.getTime() + days * MINUTES_PER_DAY * MS_PER_MINUTE);
}

export function minutesBetween(start: Date, end: Date): number {
  return (end.getTime() - start.getTime()) / MS_PER_MINUTE;
}
