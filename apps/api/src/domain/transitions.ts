// Booking state machine (spec section 4.5.1, FR-38).
import type { BookingStatus } from './types.js';

export type TransitionActor = 'owner' | 'manager' | 'admin' | 'system';

interface TransitionRule {
  from: BookingStatus;
  to: BookingStatus;
  actors: readonly TransitionActor[];
  /** The transition is only allowed before the booking start time. */
  beforeStart?: boolean;
  /** Manager and admin must give a reason. */
  reasonRequiredFor?: readonly TransitionActor[];
}

export const TRANSITIONS: readonly TransitionRule[] = [
  { from: 'pending', to: 'confirmed', actors: ['manager', 'admin'], beforeStart: true },
  { from: 'pending', to: 'rejected', actors: ['manager', 'admin'], reasonRequiredFor: ['manager', 'admin'] },
  {
    from: 'pending',
    to: 'cancelled',
    actors: ['owner', 'manager', 'admin'],
    beforeStart: true,
    reasonRequiredFor: ['manager', 'admin'],
  },
  { from: 'pending', to: 'expired', actors: ['system'] },
  {
    from: 'confirmed',
    to: 'cancelled',
    actors: ['owner', 'manager', 'admin'],
    beforeStart: true,
    reasonRequiredFor: ['manager', 'admin'],
  },
  { from: 'confirmed', to: 'no_show', actors: ['system'] },
  { from: 'confirmed', to: 'completed', actors: ['system'] },
];

export const TERMINAL_STATUSES: readonly BookingStatus[] = [
  'rejected',
  'cancelled',
  'expired',
  'no_show',
  'completed',
];

export function isTerminal(status: BookingStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export type TransitionError = 'INVALID_TRANSITION' | 'NOT_ALLOWED_FOR_ACTOR' | 'STARTED' | 'REASON_REQUIRED';

export interface TransitionCheck {
  from: BookingStatus;
  to: BookingStatus;
  actor: TransitionActor;
  startTime: Date;
  now: Date;
  reason?: string | null;
}

/** Returns why a transition is refused, or null when it is allowed. */
export function transitionError(check: TransitionCheck): TransitionError | null {
  const rule = TRANSITIONS.find((t) => t.from === check.from && t.to === check.to);
  if (!rule) return 'INVALID_TRANSITION';
  if (!rule.actors.includes(check.actor)) return 'NOT_ALLOWED_FOR_ACTOR';
  if (rule.beforeStart && check.now >= check.startTime) return 'STARTED';
  if (rule.reasonRequiredFor?.includes(check.actor) && !check.reason?.trim()) return 'REASON_REQUIRED';
  return null;
}

export function canTransition(from: BookingStatus, to: BookingStatus, actor: TransitionActor): boolean {
  return TRANSITIONS.some((t) => t.from === from && t.to === to && t.actors.includes(actor));
}

/** Statuses a booking may legally move from to reach `to`. */
export function sourcesFor(to: BookingStatus, actor: TransitionActor): BookingStatus[] {
  return TRANSITIONS.filter((t) => t.to === to && t.actors.includes(actor)).map((t) => t.from);
}
