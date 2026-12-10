// Weekly opening hours validation (FR-16).
import type { OpeningWindow } from './types.js';
import { timeToMinutes } from './time.js';

/** Returns a human-readable problem with the windows, or null when valid. */
export function openingHoursProblem(windows: OpeningWindow[]): string | null {
  for (const w of windows) {
    if (!Number.isInteger(w.weekday) || w.weekday < 0 || w.weekday > 6) {
      return `Invalid weekday ${w.weekday}`;
    }
    if (timeToMinutes(w.closesAt) <= timeToMinutes(w.opensAt)) {
      return `Window ${w.opensAt}-${w.closesAt} must close after it opens`;
    }
  }
  for (let day = 0; day <= 6; day += 1) {
    const sorted = windows
      .filter((w) => w.weekday === day)
      .map((w) => ({ open: timeToMinutes(w.opensAt), close: timeToMinutes(w.closesAt) }))
      .sort((a, b) => a.open - b.open);
    for (let i = 1; i < sorted.length; i += 1) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      if (prev && curr && curr.open < prev.close) {
        return `Opening windows overlap on weekday ${day}`;
      }
    }
  }
  return null;
}

/** Normalizes "HH:mm:ss" from PostgreSQL to "HH:mm". */
export function normalizeTime(value: string): string {
  return value.slice(0, 5);
}
