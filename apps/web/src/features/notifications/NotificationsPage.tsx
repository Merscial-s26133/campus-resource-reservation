// Notification list (section 6.2 item 7, FR-40, FR-41).
import { useState } from 'react';
import { Link } from 'react-router';
import { Button, EmptyState, ErrorState, LoadingState, PageHeader, Pagination, cx } from '../../components/ui';
import { fmtDateTime } from '../../lib/time';
import { useMarkRead, useNotifications } from '../queries';
import { notificationHref } from './links';

const typeMark: Record<string, string> = {
  booking_confirmed: '✓',
  booking_approved: '✓',
  booking_pending_approval: '?',
  booking_rejected: '✕',
  booking_cancelled: '✕',
  booking_expired: '⌛',
  booking_no_show: '!',
  booking_reminder: '◷',
};

export function NotificationsPage() {
  const [page, setPage] = useState(1);
  const notifications = useNotifications(page);
  const markRead = useMarkRead();

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Inbox" title="Notifications">
        <Button
          size="sm"
          variant="secondary"
          disabled={!notifications.data?.unread}
          busy={markRead.isPending && markRead.variables === 'all'}
          onClick={() => markRead.mutate('all')}
        >
          Mark all as read
        </Button>
      </PageHeader>
      {notifications.isPending ? (
        <LoadingState />
      ) : notifications.isError ? (
        <ErrorState error={notifications.error} onRetry={() => void notifications.refetch()} />
      ) : notifications.data.items.length === 0 ? (
        <EmptyState title="All quiet">You will be notified here when a booking changes.</EmptyState>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-rule border border-ink bg-card">
            {notifications.data.items.map((n) => (
              <li key={n.id} className={cx('relative flex gap-4 px-4 py-4', !n.readAt && 'bg-signal-soft/40')}>
                <span
                  aria-hidden
                  className={cx(
                    'tabular flex h-9 w-9 shrink-0 items-center justify-center border text-lg font-bold',
                    n.readAt ? 'border-rule text-ink-3' : 'border-ink bg-ink text-paper',
                  )}
                >
                  {typeMark[n.type] ?? '•'}
                </span>
                <div className="min-w-0 flex-1">
                  <Link
                    to={notificationHref(n)}
                    onClick={() => !n.readAt && markRead.mutate(n.id)}
                    className="font-bold after:absolute after:inset-0 hover:text-signal"
                  >
                    {!n.readAt && <span className="sr-only">Unread: </span>}
                    {n.title}
                  </Link>
                  <p className="text-sm text-ink-2">{n.body}</p>
                  <p className="tabular mt-1 text-xs text-ink-3">{fmtDateTime(n.createdAt)}</p>
                </div>
                {!n.readAt && <span className="mt-2 h-2.5 w-2.5 shrink-0 bg-signal" aria-hidden />}
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={notifications.data.pageSize} total={notifications.data.total} onChange={setPage} />
        </>
      )}
    </div>
  );
}
