import { describe, expect, it } from 'vitest';
import { buildDaySlots, selectRange, selectionProblem } from './slots';
import { dayBounds, localToUtc } from './time';

const TZ = 'Asia/Tokyo';
const resource = {
  slotMinutes: 60 as const,
  openingHours: [{ weekday: 2, opensAt: '09:00', closesAt: '13:00' }],
  maxAdvanceDays: 14,
  minDurationMinutes: 60,
  maxDurationMinutes: 120,
  capacity: 4,
};
const date = '2026-12-15'; // Tuesday
const now = new Date('2026-12-14T00:00:00Z');
const open = [{ startTime: '2026-12-15T00:00:00.000Z', endTime: '2026-12-15T04:00:00.000Z' }];

describe('slot grid', () => {
  it('builds one slot per step inside opening hours, in campus time', () => {
    const slots = buildDaySlots(date, resource, { open, busy: [], blackouts: [] }, now, TZ);
    expect(slots.map((s) => s.minutes)).toEqual([540, 600, 660, 720]);
    expect(slots[0]?.start.toISOString()).toBe('2026-12-15T00:00:00.000Z');
    expect(slots.every((s) => s.state === 'free')).toBe(true);
  });

  it('marks busy and blackout slots', () => {
    const slots = buildDaySlots(
      date,
      resource,
      {
        open,
        busy: [{ startTime: '2026-12-15T01:00:00.000Z', endTime: '2026-12-15T02:00:00.000Z' }],
        blackouts: [{ startTime: '2026-12-15T03:00:00.000Z', endTime: '2026-12-15T04:00:00.000Z' }],
      },
      now,
      TZ,
    );
    expect(slots.map((s) => s.state)).toEqual(['free', 'busy', 'free', 'blackout']);
  });

  it('a closed day has no slots', () => {
    expect(buildDaySlots('2026-12-16', resource, { open: [], busy: [], blackouts: [] }, now, TZ)).toEqual([]);
  });

  it('validates the selection like FR-23', () => {
    const slots = buildDaySlots(date, resource, { open, busy: [], blackouts: [] }, now, TZ);
    expect(selectionProblem(selectRange(slots, 0, 1), 2, resource)).toBeNull();
    expect(selectionProblem(selectRange(slots, 0, 2), 2, resource)).toMatch(/Maximum/);
    expect(selectionProblem(selectRange(slots, 0, 0), 9, resource)).toMatch(/Capacity/);
  });
});

describe('time helpers', () => {
  it('computes the UTC bounds of a Tokyo day', () => {
    expect(dayBounds('2026-12-15', TZ)).toEqual({
      from: '2026-12-14T15:00:00.000Z',
      to: '2026-12-15T15:00:00.000Z',
    });
    expect(localToUtc('2026-12-15', 1440, TZ).toISOString()).toBe('2026-12-15T15:00:00.000Z');
  });
});
