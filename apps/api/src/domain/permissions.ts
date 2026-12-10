// Role and ownership helpers (FR-06, FR-29, section 9.2).
import type { Booking, Profile, UserRole } from './types.js';
import type { TransitionActor } from './transitions.js';

export type Viewer = Pick<Profile, 'id' | 'role' | 'accountStatus'>;

export function isActive(user: Viewer): boolean {
  return user.accountStatus === 'active';
}

export function isAdmin(user: Viewer | null | undefined): boolean {
  return !!user && user.role === 'admin' && isActive(user);
}

export function hasRole(user: Viewer, roles: readonly UserRole[]): boolean {
  return roles.includes(user.role);
}

/**
 * Managers manage only the resources assigned to them; admins manage all.
 * `isAssignedManager` comes from the resource_managers table.
 */
export function canManageResource(user: Viewer | null | undefined, isAssignedManager: boolean): boolean {
  if (!user || !isActive(user)) return false;
  if (user.role === 'admin') return true;
  return user.role === 'manager' && isAssignedManager;
}

export function isBookingOwner(user: Viewer, booking: Pick<Booking, 'userId'>): boolean {
  return user.id === booking.userId;
}

/** FR-29: owner, manager of the resource, or admin. */
export function canViewBooking(
  user: Viewer,
  booking: Pick<Booking, 'userId'>,
  isAssignedManager: boolean,
): boolean {
  return isBookingOwner(user, booking) || canManageResource(user, isAssignedManager);
}

/**
 * The actor role a user plays on a booking. Owners act as owners even when
 * they are also staff, so they never need to give a reason on their own booking.
 */
export function actorFor(
  user: Viewer,
  booking: Pick<Booking, 'userId'>,
  isAssignedManager: boolean,
): TransitionActor | null {
  if (isBookingOwner(user, booking)) return 'owner';
  if (user.role === 'admin' && isActive(user)) return 'admin';
  if (canManageResource(user, isAssignedManager)) return 'manager';
  return null;
}

/** Staff actor for approve/reject (owners cannot approve their own request). */
export function staffActorFor(user: Viewer, isAssignedManager: boolean): TransitionActor | null {
  if (user.role === 'admin' && isActive(user)) return 'admin';
  if (canManageResource(user, isAssignedManager)) return 'manager';
  return null;
}
