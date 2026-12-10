// In-app notifications (FR-39 .. FR-42). Notification failures are logged and
// never fail the action that triggered them.
import { formatInTimeZone } from 'date-fns-tz';
import type { AppDeps } from '../deps.js';
import type { Booking, NotificationType } from '../domain/types.js';
import { errors } from '../lib/errors.js';
import type { NewNotification, NotificationQuery } from '../repositories/types.js';

export class NotificationsService {
  constructor(private readonly deps: AppDeps) {}

  private when(booking: Pick<Booking, 'startTime' | 'endTime'>): string {
    const tz = this.deps.config.campusTimezone;
    const start = formatInTimeZone(new Date(booking.startTime), tz, 'EEE d MMM yyyy, HH:mm');
    const end = formatInTimeZone(new Date(booking.endTime), tz, 'HH:mm');
    return `${start}–${end}`;
  }

  async send(rows: NewNotification[]): Promise<void> {
    try {
      await this.deps.repo.createNotifications(rows);
    } catch (error) {
      this.deps.logger.warn('Notification could not be stored', {
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** Builds a booking notification for one recipient (FR-40, FR-41). */
  bookingNotice(
    type: NotificationType,
    recipientId: string,
    booking: Booking,
    resourceName: string,
    reason?: string | null,
  ): NewNotification {
    const when = this.when(booking);
    const text: Record<NotificationType, [string, string]> = {
      booking_confirmed: ['Booking confirmed', `${resourceName}, ${when}.`],
      booking_pending_approval: ['New booking request', `${resourceName}, ${when}, is waiting for your approval.`],
      booking_approved: ['Booking approved', `Your request for ${resourceName}, ${when}, was approved.`],
      booking_rejected: ['Booking rejected', `Your request for ${resourceName}, ${when}, was rejected.`],
      booking_cancelled: ['Booking cancelled', `Your booking of ${resourceName}, ${when}, was cancelled.`],
      booking_expired: ['Booking request expired', `Your request for ${resourceName}, ${when}, expired.`],
      booking_no_show: ['No-show recorded', `You did not check in to ${resourceName}, ${when}.`],
      booking_reminder: ['Booking starts soon', `${resourceName}, ${when}. Remember to check in.`],
    };
    const [title, body] = text[type];
    return {
      recipientId,
      type,
      title,
      body: reason ? `${body} Reason: ${reason}` : body,
      bookingId: booking.id,
      resourceId: booking.resourceId,
    };
  }

  /** Managers of the resource, or the admins when nobody manages it. */
  async approversFor(resourceId: string): Promise<string[]> {
    const managers = await this.deps.repo.listManagers(resourceId);
    const active: string[] = [];
    for (const m of managers) {
      const profile = await this.deps.repo.getProfile(m.id);
      if (profile?.accountStatus === 'active') active.push(m.id);
    }
    return active.length > 0 ? active : this.deps.repo.listActiveAdminIds();
  }

  list(userId: string, query: NotificationQuery) {
    return this.deps.repo.listNotifications(userId, query);
  }

  async markRead(userId: string, id: string) {
    const n = await this.deps.repo.markNotificationRead(id, userId, this.deps.clock().toISOString());
    if (!n) throw errors.notFound('Notification');
    return n;
  }

  async markAllRead(userId: string) {
    const updated = await this.deps.repo.markAllNotificationsRead(userId, this.deps.clock().toISOString());
    return { updated };
  }
}
