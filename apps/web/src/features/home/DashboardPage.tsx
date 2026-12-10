// Member dashboard (section 6.2): next bookings and recent notifications.
import { useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState, Notice, PageHeader } from '../../components/ui';
import { fmtDateTime } from '../../lib/time';
import { isStaff, useAuth } from '../auth/AuthProvider';
import { BookingActions } from '../bookings/BookingActions';
import { BookingTicket } from '../bookings/BookingTicket';
import { notificationHref } from '../notifications/links';
import { useManagedBookings, useMyBookings, useNotifications } from '../queries';

export function DashboardPage() {
  const { me } = useAuth();
  const [now] = useState(() => new Date().toISOString());
  const upcoming = useMyBookings({ status: ['pending', 'confirmed'], from: now, pageSize: 5 });
  const notifications = useNotifications(1);
  const queue = useManagedBookings({ status: ['pending'], pageSize: 1 }, isStaff(me));

  return (
    <>
      <PageHeader eyebrow="Dashboard" title={`Hello, ${me?.displayName ?? ''}`}>
        <Link to="/resources" className="border border-ink bg-ink px-4 py-2.5 font-bold text-paper hover:bg-signal">
          Book a resource
        </Link>
      </PageHeader>

      {me?.accountStatus === 'suspended' && (
        <div className="mb-8">
          <Notice tone="error">Your account is suspended{me.suspensionReason ? `: ${me.suspensionReason}` : ''}.</Notice>
        </div>
      )}
      {isStaff(me) && queue.data && queue.data.total > 0 && (
        <div className="mb-8">
          <Notice tone="warn">
            <strong>{queue.data.total}</strong> request{queue.data.total > 1 ? 's' : ''} waiting for your approval.{' '}
            <Link to="/manage" className="font-bold underline">
              Review
            </Link>
          </Notice>
        </div>
      )}

      <div className="grid gap-10 lg:grid-cols-[1fr_22rem] [&>*]:min-w-0">
        <section aria-labelledby="next-heading">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 id="next-heading" className="text-2xl">Coming up</h2>
            <Link to="/bookings" className="text-sm font-bold text-signal underline">
              All bookings
            </Link>
          </div>
          {upcoming.isPending ? (
            <LoadingState />
          ) : upcoming.isError ? (
            <ErrorState error={upcoming.error} onRetry={() => void upcoming.refetch()} />
          ) : upcoming.data.items.length === 0 ? (
            <EmptyState title="Nothing booked">
              <Link to="/resources" className="font-bold text-signal underline">
                Find a free slot
              </Link>
            </EmptyState>
          ) : (
            <ul className="flex flex-col gap-3">
              {upcoming.data.items.map((b) => (
                <BookingTicket key={b.id} booking={b}>
                  <BookingActions booking={b} />
                </BookingTicket>
              ))}
            </ul>
          )}
        </section>

        <aside aria-labelledby="notif-heading">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 id="notif-heading" className="text-2xl">Latest news</h2>
            <Link to="/notifications" className="text-sm font-bold text-signal underline">
              All
            </Link>
          </div>
          {notifications.isPending ? (
            <LoadingState />
          ) : notifications.isError ? (
            <ErrorState error={notifications.error} />
          ) : notifications.data.items.length === 0 ? (
            <EmptyState title="No notification" />
          ) : (
            <ul className="divide-y divide-rule border border-ink bg-card">
              {notifications.data.items.slice(0, 6).map((n) => (
                <li key={n.id}>
                  <Link to={notificationHref(n)} className="block px-4 py-3 hover:bg-paper-2">
                    <span className="flex items-center gap-2 font-bold">
                      {!n.readAt && <span className="h-2 w-2 shrink-0 bg-signal" aria-label="Unread" />}
                      {n.title}
                    </span>
                    <span className="tabular text-xs text-ink-3">{fmtDateTime(n.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </>
  );
}
