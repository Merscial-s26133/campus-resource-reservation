import type { AppNotification } from '../../lib/types';

/** FR-41: every notification links to its booking or resource. */
export function notificationHref(n: Pick<AppNotification, 'type' | 'bookingId' | 'resourceId'>): string {
  if (n.type === 'booking_pending_approval') return '/manage';
  if (n.bookingId) return `/bookings/${n.bookingId}`;
  if (n.resourceId) return `/resources/${n.resourceId}`;
  return '/notifications';
}
