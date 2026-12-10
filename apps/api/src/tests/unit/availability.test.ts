import { describe, expect, it } from 'vitest';
import {
  computeAvailability,
  isPeriodAvailable,
  isWithinOpeningHours,
  openingIntervals,
} from '../../domain/availability.js';
import { mergeIntervals, subtractIntervals, covers } from '../../domain/intervals.js';
import { openingHoursProblem } from '../../domain/openingHours.js';

const d = (iso: string) => new Date(iso);

describe('interval helpers', () => {
  it('merges overlapping and touching intervals', () => {
    const merged = mergeIntervals([
      { start: d('2026-01-01T10:00:00Z'), end: d('2026-01-01T11:00:00Z') },
      { start: d('2026-01-01T11:00:00Z'), end: d('2026-01-01T12:00:00Z') },
      { start: d('2026-01-01T09:00:00Z'), end: d('2026-01-01T10:30:00Z') },
    ]);
    expect(merged).toEqual([{ start: d('2026-01-01T09:00:00Z'), end: d('2026-01-01T12:00:00Z') }]);
  });

  it('subtracts busy periods from open periods', () => {
    const free = subtractIntervals(
      [{ start: d('2026-01-01T08:00:00Z'), end: d('2026-01-01T12:00:00Z') }],
      [
        { start: d('2026-01-01T09:00:00Z'), end: d('2026-01-01T10:00:00Z') },
        { start: d('2026-01-01T11:30:00Z'), end: d('2026-01-01T13:00:00Z') },
      ],
    );
    expect(free).toEqual([
      { start: d('2026-01-01T08:00:00Z'), end: d('2026-01-01T09:00:00Z') },
      { start: d('2026-01-01T10:00:00Z'), end: d('2026-01-01T11:30:00Z') },
    ]);
  });

  it('detects gaps in coverage', () => {
    const parts = [
      { start: d('2026-01-01T08:00:00Z'), end: d('2026-01-01T09:00:00Z') },
      { start: d('2026-01-01T09:30:00Z'), end: d('2026-01-01T10:00:00Z') },
    ];
    expect(covers(parts, { start: d('2026-01-01T08:00:00Z'), end: d('2026-01-01T10:00:00Z') })).toBe(false);
    expect(covers(parts, { start: d('2026-01-01T08:15:00Z'), end: d('2026-01-01T09:00:00Z') })).toBe(true);
  });
});

describe('FR-16 opening hours in the campus time zone', () => {
  const weekdays = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opensAt: '08:00', closesAt: '20:00' }));

  it('builds UTC intervals from Tokyo wall-clock hours', () => {
    const open = openingIntervals(d('2026-12-14T00:00:00Z'), d('2026-12-15T00:00:00Z'), weekdays, 'Asia/Tokyo');
    // Monday 09:00-20:00 JST (clipped at "from"), then Tuesday 08:00 JST is 23:00Z the day before.
    expect(open[0]).toEqual({ start: d('2026-12-14T00:00:00Z'), end: d('2026-12-14T11:00:00Z') });
    expect(open[1]).toEqual({ start: d('2026-12-14T23:00:00Z'), end: d('2026-12-15T00:00:00Z') });
  });

  it('supports a window that ends at 24:00 and continues the next day', () => {
    const windows = [
      { weekday: 1, opensAt: '20:00', closesAt: '24:00' },
      { weekday: 2, opensAt: '00:00', closesAt: '02:00' },
    ];
    // Monday 22:00 to Tuesday 01:00 Tokyo time.
    const period = { start: d('2026-12-14T13:00:00Z'), end: d('2026-12-14T16:00:00Z') };
    expect(isWithinOpeningHours(period, windows, 'Asia/Tokyo')).toBe(true);
  });

  it('handles the daylight saving change (Europe/Paris, 29 March 2026)', () => {
    const sunday = [{ weekday: 0, opensAt: '01:00', closesAt: '05:00' }];
    const open = openingIntervals(d('2026-03-28T12:00:00Z'), d('2026-03-29T12:00:00Z'), sunday, 'Europe/Paris');
    // 01:00 CET = 00:00Z. 05:00 CEST = 03:00Z. The local day loses one hour.
    expect(open).toEqual([{ start: d('2026-03-29T00:00:00Z'), end: d('2026-03-29T03:00:00Z') }]);
  });

  it('keeps 09:00 local before and after the daylight saving change', () => {
    const everyDay = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensAt: '09:00', closesAt: '10:00' }));
    const before = { start: d('2026-03-27T08:00:00Z'), end: d('2026-03-27T09:00:00Z') }; // Fri 09:00 CET
    const after = { start: d('2026-03-30T07:00:00Z'), end: d('2026-03-30T08:00:00Z') }; // Mon 09:00 CEST
    expect(isWithinOpeningHours(before, everyDay, 'Europe/Paris')).toBe(true);
    expect(isWithinOpeningHours(after, everyDay, 'Europe/Paris')).toBe(true);
    const wrong = { start: d('2026-03-30T08:00:00Z'), end: d('2026-03-30T09:00:00Z') }; // 10:00 CEST
    expect(isWithinOpeningHours(wrong, everyDay, 'Europe/Paris')).toBe(false);
  });

  it('validates window definitions', () => {
    expect(openingHoursProblem([{ weekday: 1, opensAt: '08:00', closesAt: '12:00' }])).toBeNull();
    expect(openingHoursProblem([{ weekday: 1, opensAt: '12:00', closesAt: '08:00' }])).toMatch(/close after/);
    expect(
      openingHoursProblem([
        { weekday: 1, opensAt: '08:00', closesAt: '12:00' },
        { weekday: 1, opensAt: '11:00', closesAt: '13:00' },
      ]),
    ).toMatch(/overlap/);
    expect(openingHoursProblem([{ weekday: 7, opensAt: '08:00', closesAt: '12:00' }])).toMatch(/weekday/);
  });
});

describe('FR-25 availability computation', () => {
  const windows = [{ weekday: 2, opensAt: '08:00', closesAt: '12:00' }];
  const from = d('2026-12-14T15:00:00Z'); // Tue 00:00 JST
  const to = d('2026-12-15T15:00:00Z'); // Wed 00:00 JST

  it('returns open, busy, blackout and free periods', () => {
    const result = computeAvailability({
      from,
      to,
      windows,
      timeZone: 'Asia/Tokyo',
      busy: [{ startTime: '2026-12-15T00:00:00Z', endTime: '2026-12-15T01:00:00Z' }], // 09:00-10:00 JST
      blackouts: [{ startTime: '2026-12-15T02:00:00Z', endTime: '2026-12-15T02:30:00Z' }], // 11:00-11:30 JST
    });
    expect(result.open).toEqual([{ startTime: '2026-12-14T23:00:00.000Z', endTime: '2026-12-15T03:00:00.000Z' }]);
    expect(result.free).toEqual([
      { startTime: '2026-12-14T23:00:00.000Z', endTime: '2026-12-15T00:00:00.000Z' },
      { startTime: '2026-12-15T01:00:00.000Z', endTime: '2026-12-15T02:00:00.000Z' },
      { startTime: '2026-12-15T02:30:00.000Z', endTime: '2026-12-15T03:00:00.000Z' },
    ]);
    expect(result.timezone).toBe('Asia/Tokyo');
  });

  it('FR-30 busy periods carry only times', () => {
    const result = computeAvailability({
      from,
      to,
      windows,
      timeZone: 'Asia/Tokyo',
      busy: [{ startTime: '2026-12-15T00:00:00Z', endTime: '2026-12-15T01:00:00Z' }],
      blackouts: [],
    });
    for (const period of result.busy) expect(Object.keys(period).sort()).toEqual(['endTime', 'startTime']);
  });

  it('FR-10 checks a period against hours, blackouts and bookings', () => {
    const period = { start: d('2026-12-15T00:00:00Z'), end: d('2026-12-15T01:00:00Z') };
    expect(isPeriodAvailable(period, windows, [], [], 'Asia/Tokyo')).toBe(true);
    expect(
      isPeriodAvailable(period, windows, [], [{ startTime: '2026-12-15T00:30:00Z', endTime: '2026-12-15T01:30:00Z' }], 'Asia/Tokyo'),
    ).toBe(false);
  });
});
