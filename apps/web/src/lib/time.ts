// Campus time zone helpers (spec section 6.5: times shown in the campus zone).
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { env } from './env';

export const TZ = env.campusTimezone;

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function fmt(iso: string | Date, pattern: string, tz = TZ): string {
  return formatInTimeZone(typeof iso === 'string' ? new Date(iso) : iso, tz, pattern);
}

export const fmtDate = (iso: string | Date, tz = TZ) => fmt(iso, 'EEE d MMM yyyy', tz);
export const fmtTime = (iso: string | Date, tz = TZ) => fmt(iso, 'HH:mm', tz);
export const fmtDateTime = (iso: string | Date, tz = TZ) => fmt(iso, 'EEE d MMM, HH:mm', tz);

export function fmtRange(start: string, end: string, tz = TZ): string {
  return `${fmt(start, 'EEE d MMM', tz)} · ${fmtTime(start, tz)}–${fmtTime(end, tz)}`;
}

/** Short zone label, e.g. "GMT+9 (Asia/Tokyo)". */
export function zoneLabel(tz = TZ, at = new Date()): string {
  return `${formatInTimeZone(at, tz, 'zzz')} (${tz})`;
}

/** Today's local date in the campus zone, "yyyy-MM-dd". */
export function todayLocal(tz = TZ, now = new Date()): string {
  return formatInTimeZone(now, tz, 'yyyy-MM-dd');
}

export function addDaysToDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** Monday of the week containing the date. */
export function startOfWeek(date: string): string {
  const wd = weekdayOf(date);
  return addDaysToDate(date, wd === 0 ? -6 : 1 - wd);
}

export function timeToMinutes(value: string): number {
  const [h = '0', m = '0'] = value.split(':');
  return Number(h) * 60 + Number(m);
}

export function minutesToTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** UTC instant of a local wall-clock time; minutes may reach 1440. */
export function localToUtc(date: string, minutes: number, tz = TZ): Date {
  if (minutes >= 1440) return localToUtc(addDaysToDate(date, 1), minutes - 1440, tz);
  return fromZonedTime(`${date}T${minutesToTime(minutes)}:00`, tz);
}

/** UTC bounds of a local calendar day. */
export function dayBounds(date: string, tz = TZ): { from: string; to: string } {
  return { from: localToUtc(date, 0, tz).toISOString(), to: localToUtc(date, 1440, tz).toISOString() };
}

/** Converts a datetime-local input value (campus time) to a UTC ISO string. */
export function localInputToIso(value: string, tz = TZ): string {
  return fromZonedTime(value, tz).toISOString();
}

/** Formats a UTC instant for a datetime-local input in campus time. */
export function isoToLocalInput(iso: string, tz = TZ): string {
  return formatInTimeZone(new Date(iso), tz, "yyyy-MM-dd'T'HH:mm");
}

export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h} h ${m} min`;
  if (h) return `${h} h`;
  return `${m} min`;
}
