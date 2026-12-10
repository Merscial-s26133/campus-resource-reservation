import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { StatusBadge } from '../../components/ui';
import type { Booking } from '../../lib/types';
import { fmt, fmtTime } from '../../lib/time';

/** Booking shown as a ticket stub: date on the left, details on the right. */
export function BookingTicket({ booking, children, showUser }: { booking: Booking; children?: ReactNode; showUser?: boolean }) {
  return (
    <li className="ticket flex animate-rise flex-col sm:flex-row">
      <div className="flex w-[5.5rem] shrink-0 flex-col items-center justify-center px-2 py-4 text-center">
        <span className="eyebrow">{fmt(booking.startTime, 'MMM')}</span>
        <span className="font-display text-4xl font-bold leading-none">{fmt(booking.startTime, 'd')}</span>
        <span className="eyebrow mt-1">{fmt(booking.startTime, 'EEE')}</span>
      </div>
      <div className="flex flex-1 flex-col gap-2 px-5 py-4 sm:pl-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to={`/bookings/${booking.id}`} className="text-lg font-bold hover:text-signal hover:underline">
            {booking.resourceName || 'Booking'}
          </Link>
          <StatusBadge status={booking.status} />
        </div>
        <p className="tabular text-sm">
          {fmtTime(booking.startTime)}–{fmtTime(booking.endTime)} · {booking.attendees} attendee{booking.attendees > 1 ? 's' : ''}
          {booking.checkedInAt && <span className="ml-2 text-free">✓ checked in</span>}
        </p>
        <p className="text-sm text-ink-2">
          {showUser && booking.userDisplayName && <strong className="text-ink">{booking.userDisplayName} — </strong>}
          {booking.purpose}
        </p>
        {booking.decisionReason && (booking.status === 'rejected' || booking.status === 'cancelled') && (
          <p className="text-sm text-signal">Reason: {booking.decisionReason}</p>
        )}
        {children && <div className="pt-1">{children}</div>}
      </div>
    </li>
  );
}
