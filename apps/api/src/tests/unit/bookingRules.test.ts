import { describe, expect, it } from 'vitest';
import {
  checkInError,
  canEditBooking,
  initialStatus,
  isOnSlotGrid,
  validateBooking,
  type BookingContext,
} from '../../domain/bookingRules.js';

const TZ = 'Asia/Tokyo';
// Monday 14 December 2026, 09:00 in Tokyo.
const NOW = new Date('2026-12-14T00:00:00Z');

const weekdays = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opensAt: '08:00', closesAt: '20:00' }));

function ctx(overrides: Partial<BookingContext> = {}): BookingContext {
  return {
    resource: {
      isActive: true,
      capacity: 6,
      approvalMode: 'auto',
      slotMinutes: 30,
      minDurationMinutes: 30,
      maxDurationMinutes: 180,
      maxAdvanceDays: 14,
    },
    openingHours: weekdays,
    blackouts: [],
    activeBookingsCount: 0,
    maxActiveBookings: 5,
    now: NOW,
    timeZone: TZ,
    ...overrides,
  };
}

// Tuesday 15 December 14:00-15:30 Tokyo time.
const valid = {
  start: new Date('2026-12-15T05:00:00Z'),
  end: new Date('2026-12-15T06:30:00Z'),
  attendees: 4,
};

describe('FR-23 booking validation', () => {
  it('accepts a valid request', () => {
    expect(validateBooking(valid, ctx())).toBeNull();
  });

  it('FR-13 rejects an inactive resource', () => {
    const c = ctx();
    expect(validateBooking(valid, { ...c, resource: { ...c.resource, isActive: false } })).toBe('RESOURCE_INACTIVE');
  });

  it('rejects a start in the past (PAST_START)', () => {
    const past = { ...valid, start: new Date('2026-12-13T23:00:00Z'), end: new Date('2026-12-13T23:30:00Z') };
    expect(validateBooking(past, ctx())).toBe('PAST_START');
  });

  it('rejects a start equal to now (PAST_START)', () => {
    const atNow = { ...valid, start: NOW, end: new Date('2026-12-14T00:30:00Z') };
    expect(validateBooking(atNow, ctx())).toBe('PAST_START');
  });

  it('rejects a start off the slot grid (NOT_ON_SLOT_GRID)', () => {
    const off = { ...valid, start: new Date('2026-12-15T05:10:00Z') };
    expect(validateBooking(off, ctx())).toBe('NOT_ON_SLOT_GRID');
  });

  it('rejects an end off the slot grid (NOT_ON_SLOT_GRID)', () => {
    const off = { ...valid, end: new Date('2026-12-15T06:45:00Z') };
    expect(validateBooking(off, ctx())).toBe('NOT_ON_SLOT_GRID');
  });

  it('rejects seconds inside a slot (NOT_ON_SLOT_GRID)', () => {
    const off = { ...valid, start: new Date('2026-12-15T05:00:30Z') };
    expect(validateBooking(off, ctx())).toBe('NOT_ON_SLOT_GRID');
  });

  it('rejects a duration below the minimum (INVALID_DURATION)', () => {
    const c = ctx();
    const rules = { ...c.resource, minDurationMinutes: 60 };
    const short = { ...valid, end: new Date('2026-12-15T05:30:00Z') };
    expect(validateBooking(short, { ...c, resource: rules })).toBe('INVALID_DURATION');
  });

  it('rejects a duration above the maximum (INVALID_DURATION)', () => {
    const long = { ...valid, end: new Date('2026-12-15T08:30:00Z') };
    expect(validateBooking(long, ctx())).toBe('INVALID_DURATION');
  });

  it('rejects an end before the start (INVALID_DURATION)', () => {
    const reversed = { ...valid, start: valid.end, end: valid.start };
    expect(validateBooking(reversed, ctx())).toBe('INVALID_DURATION');
  });

  it('rejects a start beyond max_advance_days (TOO_FAR_IN_ADVANCE)', () => {
    const far = { ...valid, start: new Date('2026-12-29T05:00:00Z'), end: new Date('2026-12-29T06:00:00Z') };
    expect(validateBooking(far, ctx())).toBe('TOO_FAR_IN_ADVANCE');
  });

  it('rejects more attendees than capacity (CAPACITY_EXCEEDED)', () => {
    expect(validateBooking({ ...valid, attendees: 7 }, ctx())).toBe('CAPACITY_EXCEEDED');
  });

  it('rejects a period that starts before opening (OUTSIDE_OPENING_HOURS)', () => {
    // 07:30-08:30 Tokyo time.
    const early = { ...valid, start: new Date('2026-12-14T22:30:00Z'), end: new Date('2026-12-14T23:30:00Z') };
    expect(validateBooking(early, ctx())).toBe('OUTSIDE_OPENING_HOURS');
  });

  it('rejects a period that ends after closing (OUTSIDE_OPENING_HOURS)', () => {
    // 19:30-20:30 Tokyo time.
    const late = { ...valid, start: new Date('2026-12-15T10:30:00Z'), end: new Date('2026-12-15T11:30:00Z') };
    expect(validateBooking(late, ctx())).toBe('OUTSIDE_OPENING_HOURS');
  });

  it('rejects a closed day (OUTSIDE_OPENING_HOURS)', () => {
    // Saturday 19 December 10:00-11:00 Tokyo time.
    const saturday = { ...valid, start: new Date('2026-12-19T01:00:00Z'), end: new Date('2026-12-19T02:00:00Z') };
    expect(validateBooking(saturday, ctx())).toBe('OUTSIDE_OPENING_HOURS');
  });

  it('accepts a period spanning two adjacent windows', () => {
    const split = [
      { weekday: 2, opensAt: '08:00', closesAt: '14:30' },
      { weekday: 2, opensAt: '14:30', closesAt: '20:00' },
    ];
    expect(validateBooking(valid, ctx({ openingHours: split }))).toBeNull();
  });

  it('rejects a period crossing a lunch break (OUTSIDE_OPENING_HOURS)', () => {
    const lunch = [
      { weekday: 2, opensAt: '08:00', closesAt: '14:30' },
      { weekday: 2, opensAt: '15:00', closesAt: '20:00' },
    ];
    expect(validateBooking(valid, ctx({ openingHours: lunch }))).toBe('OUTSIDE_OPENING_HOURS');
  });

  it('rejects a period overlapping a blackout (BLACKOUT_PERIOD)', () => {
    const blackouts = [{ startTime: '2026-12-15T06:00:00Z', endTime: '2026-12-15T09:00:00Z' }];
    expect(validateBooking(valid, ctx({ blackouts }))).toBe('BLACKOUT_PERIOD');
  });

  it('accepts a period touching a blackout without overlapping it', () => {
    const blackouts = [{ startTime: '2026-12-15T06:30:00Z', endTime: '2026-12-15T09:00:00Z' }];
    expect(validateBooking(valid, ctx({ blackouts }))).toBeNull();
  });

  it('rejects when the user reached the active booking limit (BOOKING_LIMIT_REACHED)', () => {
    expect(validateBooking(valid, ctx({ activeBookingsCount: 5 }))).toBe('BOOKING_LIMIT_REACHED');
  });
});

describe('slot grid in the campus time zone', () => {
  it('evaluates alignment in local time for a half-hour offset zone', () => {
    // India is UTC+05:30: 10:00 local is 04:30Z.
    expect(isOnSlotGrid(new Date('2026-12-15T04:30:00Z'), 60, 'Asia/Kolkata')).toBe(true);
    expect(isOnSlotGrid(new Date('2026-12-15T04:00:00Z'), 60, 'Asia/Kolkata')).toBe(false);
  });
});

describe('FR-24 initial status', () => {
  it('auto resources confirm immediately', () => {
    expect(initialStatus('auto')).toBe('confirmed');
  });
  it('manual resources start pending', () => {
    expect(initialStatus('manual')).toBe('pending');
  });
});

describe('FR-34 check-in window', () => {
  const booking = { status: 'confirmed' as const, startTime: '2026-12-15T05:00:00Z', checkedInAt: null };

  it('opens 10 minutes before start', () => {
    expect(checkInError(booking, new Date('2026-12-15T04:49:00Z'), 15)).toBe('TOO_EARLY');
    expect(checkInError(booking, new Date('2026-12-15T04:50:00Z'), 15)).toBeNull();
  });

  it('closes after the grace period', () => {
    expect(checkInError(booking, new Date('2026-12-15T05:15:00Z'), 15)).toBeNull();
    expect(checkInError(booking, new Date('2026-12-15T05:15:01Z'), 15)).toBe('TOO_LATE');
  });

  it('requires a confirmed booking', () => {
    expect(checkInError({ ...booking, status: 'pending' }, new Date('2026-12-15T05:00:00Z'), 15)).toBe('NOT_CONFIRMED');
  });

  it('cannot check in twice', () => {
    expect(
      checkInError({ ...booking, checkedInAt: '2026-12-15T04:55:00Z' }, new Date('2026-12-15T05:00:00Z'), 15),
    ).toBe('ALREADY_CHECKED_IN');
  });
});

describe('FR-28 edit rules', () => {
  it('allows editing a future active booking', () => {
    expect(canEditBooking({ status: 'confirmed', startTime: '2026-12-15T05:00:00Z' }, NOW)).toBe(true);
  });
  it('refuses a started or terminal booking', () => {
    expect(canEditBooking({ status: 'confirmed', startTime: '2026-12-13T05:00:00Z' }, NOW)).toBe(false);
    expect(canEditBooking({ status: 'cancelled', startTime: '2026-12-15T05:00:00Z' }, NOW)).toBe(false);
  });
});
