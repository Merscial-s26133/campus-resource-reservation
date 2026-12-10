// My bookings (section 6.2 item 6, FR-26) and booking details (FR-29, FR-41).
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { EmptyState, ErrorState, LoadingState, Notice, PageHeader, Pagination, StatusBadge, Tabs } from '../../components/ui';
import type { BookingStatus } from '../../lib/types';
import { fmtDateTime, fmtRange, zoneLabel } from '../../lib/time';
import { useBooking, useMyBookings } from '../queries';
import { DecisionButtons } from '../manager/DecisionButtons';
import { BookingActions } from './BookingActions';
import { BookingTicket } from './BookingTicket';

type TabKey = 'upcoming' | 'past' | 'cancelled';

const TAB_STATUSES: Record<TabKey, BookingStatus[]> = {
  upcoming: ['pending', 'confirmed'],
  past: ['completed', 'no_show', 'expired'],
  cancelled: ['cancelled', 'rejected'],
};

export function MyBookingsPage() {
  const [tab, setTab] = useState<TabKey>('upcoming');
  const [page, setPage] = useState(1);
  const [now] = useState(() => new Date().toISOString());
  const bookings = useMyBookings({
    status: TAB_STATUSES[tab],
    from: tab === 'upcoming' ? now : undefined,
    page,
    pageSize: 10,
  });

  return (
    <>
      <PageHeader eyebrow="Member" title="My bookings">
        <Link to="/resources" className="border border-ink bg-ink px-4 py-2.5 font-bold text-paper hover:bg-signal">
          New booking
        </Link>
      </PageHeader>
      <Tabs
        label="Booking groups"
        value={tab}
        onChange={(t) => {
          setTab(t);
          setPage(1);
        }}
        tabs={[
          { value: 'upcoming', label: 'Upcoming' },
          { value: 'past', label: 'Past' },
          { value: 'cancelled', label: 'Cancelled' },
        ]}
      />
      <section role="tabpanel" aria-live="polite">
        {bookings.isPending ? (
          <LoadingState />
        ) : bookings.isError ? (
          <ErrorState error={bookings.error} onRetry={() => void bookings.refetch()} />
        ) : bookings.data.items.length === 0 ? (
          <EmptyState title={tab === 'upcoming' ? 'Nothing booked yet' : 'Nothing here'}>
            {tab === 'upcoming' && (
              <Link to="/resources" className="font-bold text-signal underline">
                Browse the catalogue
              </Link>
            )}
          </EmptyState>
        ) : (
          <>
            <ul className="flex flex-col gap-3">
              {bookings.data.items.map((b) => (
                <BookingTicket key={b.id} booking={b}>
                  <BookingActions booking={b} />
                </BookingTicket>
              ))}
            </ul>
            <Pagination page={page} pageSize={bookings.data.pageSize} total={bookings.data.total} onChange={setPage} />
          </>
        )}
      </section>
    </>
  );
}

export function BookingDetailPage() {
  const { id } = useParams();
  const booking = useBooking(id);

  if (booking.isPending) return <LoadingState />;
  if (booking.isError) return <ErrorState error={booking.error} onRetry={() => void booking.refetch()} />;
  const b = booking.data;

  const rows: [string, string][] = [
    ['When', fmtRange(b.startTime, b.endTime)],
    ['Where', b.resourceLocation],
    ['Attendees', String(b.attendees)],
    ['Purpose', b.purpose],
    ['Requested', fmtDateTime(b.createdAt)],
  ];
  if (b.userDisplayName) rows.unshift(['Booked by', b.userDisplayName]);
  if (b.decidedAt) rows.push(['Decision', `${fmtDateTime(b.decidedAt)}${b.decisionReason ? ` — ${b.decisionReason}` : ''}`]);
  if (b.checkedInAt) rows.push(['Checked in', fmtDateTime(b.checkedInAt)]);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow={`Booking · ${zoneLabel()}`} title={b.resourceName}>
        <StatusBadge status={b.status} />
      </PageHeader>

      {b.status === 'pending' && !b.userDisplayName && (
        <div className="mb-6">
          <Notice tone="warn">Waiting for a manager to approve this request.</Notice>
        </div>
      )}

      <dl className="mb-8 divide-y divide-rule border-2 border-ink bg-card">
        {rows.map(([k, v]) => (
          <div key={k} className="grid gap-1 px-5 py-3 sm:grid-cols-[9rem_1fr]">
            <dt className="eyebrow self-center">{k}</dt>
            <dd className="whitespace-pre-line">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-4">
        {b.permissions.canDecide && <DecisionButtons booking={b} />}
        {!b.userDisplayName && <BookingActions booking={b} graceMinutes={b.checkInGraceMinutes} />}
        {b.userDisplayName && b.permissions.canCancel && (b.status === 'pending' || b.status === 'confirmed') && (
          <DecisionButtons booking={b} cancelOnly />
        )}
        <Link to={`/resources/${b.resourceId}`} className="font-bold text-signal underline">
          View resource →
        </Link>
      </div>
    </div>
  );
}
