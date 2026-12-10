import { describe, expect, it } from 'vitest';
import { canTransition, isTerminal, transitionError, type TransitionActor } from '../../domain/transitions.js';
import { BOOKING_STATUSES, type BookingStatus } from '../../domain/types.js';

const start = new Date('2026-12-15T05:00:00Z');
const before = new Date('2026-12-15T04:00:00Z');
const after = new Date('2026-12-15T05:30:00Z');

describe('FR-38 booking state transitions (section 4.5.1)', () => {
  const allowed: [BookingStatus, BookingStatus, TransitionActor][] = [
    ['pending', 'confirmed', 'manager'],
    ['pending', 'confirmed', 'admin'],
    ['pending', 'rejected', 'manager'],
    ['pending', 'rejected', 'admin'],
    ['pending', 'cancelled', 'owner'],
    ['pending', 'cancelled', 'manager'],
    ['pending', 'cancelled', 'admin'],
    ['pending', 'expired', 'system'],
    ['confirmed', 'cancelled', 'owner'],
    ['confirmed', 'cancelled', 'manager'],
    ['confirmed', 'cancelled', 'admin'],
    ['confirmed', 'no_show', 'system'],
    ['confirmed', 'completed', 'system'],
  ];

  it.each(allowed)('%s -> %s is allowed for %s', (from, to, actor) => {
    expect(canTransition(from, to, actor)).toBe(true);
  });

  it('rejects every transition not in the table', () => {
    const actors: TransitionActor[] = ['owner', 'manager', 'admin', 'system'];
    for (const from of BOOKING_STATUSES) {
      for (const to of BOOKING_STATUSES) {
        for (const actor of actors) {
          const expected = allowed.some(([f, t, a]) => f === from && t === to && a === actor);
          expect(canTransition(from, to, actor), `${from}->${to} by ${actor}`).toBe(expected);
        }
      }
    }
  });

  it('terminal statuses cannot move', () => {
    for (const status of ['rejected', 'cancelled', 'expired', 'no_show', 'completed'] as const) {
      expect(isTerminal(status)).toBe(true);
      for (const to of BOOKING_STATUSES) {
        expect(canTransition(status, to, 'admin')).toBe(false);
      }
    }
    expect(isTerminal('pending')).toBe(false);
    expect(isTerminal('confirmed')).toBe(false);
  });

  it('owners cannot approve their own request', () => {
    expect(transitionError({ from: 'pending', to: 'confirmed', actor: 'owner', startTime: start, now: before })).toBe(
      'NOT_ALLOWED_FOR_ACTOR',
    );
  });

  it('cancellation is only possible before the start time', () => {
    expect(transitionError({ from: 'confirmed', to: 'cancelled', actor: 'owner', startTime: start, now: before })).toBeNull();
    expect(transitionError({ from: 'confirmed', to: 'cancelled', actor: 'owner', startTime: start, now: after })).toBe('STARTED');
    expect(transitionError({ from: 'confirmed', to: 'cancelled', actor: 'owner', startTime: start, now: start })).toBe('STARTED');
  });

  it('managers and admins must give a reason to cancel or reject', () => {
    expect(transitionError({ from: 'confirmed', to: 'cancelled', actor: 'manager', startTime: start, now: before })).toBe(
      'REASON_REQUIRED',
    );
    expect(
      transitionError({ from: 'confirmed', to: 'cancelled', actor: 'admin', startTime: start, now: before, reason: '  ' }),
    ).toBe('REASON_REQUIRED');
    expect(
      transitionError({ from: 'pending', to: 'rejected', actor: 'manager', startTime: start, now: before, reason: 'Room needed' }),
    ).toBeNull();
    expect(transitionError({ from: 'pending', to: 'rejected', actor: 'manager', startTime: start, now: before })).toBe(
      'REASON_REQUIRED',
    );
  });

  it('owners cancel without a reason', () => {
    expect(transitionError({ from: 'pending', to: 'cancelled', actor: 'owner', startTime: start, now: before })).toBeNull();
  });

  it('unknown transitions are INVALID_TRANSITION', () => {
    expect(transitionError({ from: 'cancelled', to: 'confirmed', actor: 'admin', startTime: start, now: before })).toBe(
      'INVALID_TRANSITION',
    );
  });
});
