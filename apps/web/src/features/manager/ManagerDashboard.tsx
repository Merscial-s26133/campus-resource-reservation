// Manager dashboard (section 6.3 item 9): approval queue, managed resources,
// today's bookings.
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState, PageHeader, Pagination, Tag } from '../../components/ui';
import { api } from '../../lib/apiClient';
import { dayBounds, todayLocal } from '../../lib/time';
import type { ResourceDetail, ResourceSummary } from '../../lib/types';
import { isAdmin, useAuth } from '../auth/AuthProvider';
import { BookingTicket } from '../bookings/BookingTicket';
import { useManagedBookings, useResources } from '../queries';
import { DecisionButtons } from './DecisionButtons';

type Row = Pick<ResourceSummary, 'id' | 'name' | 'location' | 'isActive' | 'approvalMode'> & { categoryName: string };

/** Resources the current user manages; admins manage every resource. */
export function useManagedResources(): { rows: Row[]; pending: boolean; error: unknown } {
  const { me } = useAuth();
  const admin = isAdmin(me);
  const all = useResources(admin ? { includeInactive: true, pageSize: 100 } : { pageSize: 1 });
  const details = useQueries({
    queries: admin
      ? []
      : (me?.managedResourceIds ?? []).map((id) => ({
          queryKey: ['resource', id],
          queryFn: () => api.get<ResourceDetail>(`/api/v1/resources/${id}`),
        })),
  });
  if (admin) {
    return {
      rows: (all.data?.items ?? []).map((r) => ({ ...r, categoryName: r.category.name })),
      pending: all.isPending,
      error: all.error,
    };
  }
  return {
    rows: details.flatMap((q) => (q.data ? [{ ...q.data, categoryName: q.data.category.name }] : [])),
    pending: details.some((q) => q.isPending),
    error: details.find((q) => q.error)?.error ?? null,
  };
}

export function ManagerDashboard() {
  const [page, setPage] = useState(1);
  const [today] = useState(() => todayLocal());
  const pending = useManagedBookings({ status: ['pending'], page, pageSize: 10 });
  const { from, to } = dayBounds(today);
  const todays = useManagedBookings({ status: ['confirmed', 'completed', 'no_show'], from, to, pageSize: 50 });
  const resources = useManagedResources();

  return (
    <>
      <PageHeader eyebrow="Manager" title="Approvals & schedule" />

      <div className="grid gap-10 lg:grid-cols-[1fr_22rem] [&>*]:min-w-0">
        <section aria-labelledby="queue-heading">
          <h2 id="queue-heading" className="mb-4 flex items-center gap-3 text-2xl">
            Waiting for approval
            {pending.data && pending.data.total > 0 && (
              <span className="tabular bg-signal px-2 text-base text-paper">{pending.data.total}</span>
            )}
          </h2>
          {pending.isPending ? (
            <LoadingState />
          ) : pending.isError ? (
            <ErrorState error={pending.error} onRetry={() => void pending.refetch()} />
          ) : pending.data.items.length === 0 ? (
            <EmptyState title="Queue is clear">No request is waiting for a decision.</EmptyState>
          ) : (
            <>
              <ul className="flex flex-col gap-3">
                {pending.data.items.map((b) => (
                  <BookingTicket key={b.id} booking={b} showUser>
                    <DecisionButtons booking={b} />
                  </BookingTicket>
                ))}
              </ul>
              <Pagination page={page} pageSize={pending.data.pageSize} total={pending.data.total} onChange={setPage} />
            </>
          )}

          <h2 className="mb-4 mt-12 text-2xl">Today</h2>
          {todays.isPending ? (
            <LoadingState />
          ) : todays.isError ? (
            <ErrorState error={todays.error} onRetry={() => void todays.refetch()} />
          ) : todays.data.items.length === 0 ? (
            <EmptyState title="No booking today" />
          ) : (
            <ul className="flex flex-col gap-3">
              {todays.data.items.map((b) => (
                <BookingTicket key={b.id} booking={b} showUser>
                  <DecisionButtons booking={b} />
                </BookingTicket>
              ))}
            </ul>
          )}
        </section>

        <aside aria-labelledby="resources-heading">
          <h2 id="resources-heading" className="mb-4 text-2xl">Your resources</h2>
          {resources.pending ? (
            <LoadingState />
          ) : resources.error ? (
            <ErrorState error={resources.error} />
          ) : resources.rows.length === 0 ? (
            <EmptyState title="No resource assigned">An administrator assigns resources to managers.</EmptyState>
          ) : (
            <ul className="divide-y divide-rule border border-ink bg-card">
              {resources.rows.map((r) => (
                <li key={r.id}>
                  <Link to={`/manage/resources/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-paper-2">
                    <span>
                      <span className="block font-bold">{r.name}</span>
                      <span className="eyebrow">{r.categoryName}</span>
                    </span>
                    {!r.isActive ? <Tag tone="signal">Inactive</Tag> : r.approvalMode === 'manual' ? <Tag tone="wait">Manual</Tag> : <Tag tone="free">Auto</Tag>}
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
