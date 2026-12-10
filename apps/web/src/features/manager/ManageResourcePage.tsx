// Manage one resource (section 6.3 item 10, 11): schedule with booker names,
// details and rules, hours, photos, blackouts, managers (admin only).
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useToast } from '../../components/Toaster';
import { Button, ConfirmDialog, EmptyState, ErrorState, LoadingState, PageHeader, Tabs, Tag } from '../../components/ui';
import { errorMessage } from '../../lib/apiClient';
import { addDaysToDate, fmt, localToUtc, startOfWeek, todayLocal } from '../../lib/time';
import type { ResourceDetail } from '../../lib/types';
import { isAdmin, useAuth } from '../auth/AuthProvider';
import { BookingTicket } from '../bookings/BookingTicket';
import { useDeactivateResource, useManagedBookings, useResource, useUpdateResource } from '../queries';
import { DecisionButtons } from './DecisionButtons';
import { BlackoutsEditor, ImagesEditor, ManagersEditor, OpeningHoursEditor } from './ResourceEditors';
import { ResourceForm } from './ResourceForm';

type TabKey = 'schedule' | 'details' | 'hours' | 'photos' | 'blackouts' | 'managers';

function Schedule({ resource }: { resource: ResourceDetail }) {
  const tz = resource.timezone;
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayLocal(tz)));
  const from = localToUtc(weekStart, 0, tz).toISOString();
  const to = localToUtc(addDaysToDate(weekStart, 7), 0, tz).toISOString();
  const bookings = useManagedBookings({
    resourceId: resource.id,
    status: ['pending', 'confirmed', 'completed', 'no_show'],
    from,
    to,
    pageSize: 100,
  });

  const days = Array.from({ length: 7 }, (_, i) => addDaysToDate(weekStart, i));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl">Week of {fmt(localToUtc(weekStart, 720, tz), 'd MMMM yyyy', tz)}</h3>
        <div className="flex gap-1">
          <Button size="sm" variant="secondary" aria-label="Previous week" onClick={() => setWeekStart(addDaysToDate(weekStart, -7))}>
            ←
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setWeekStart(startOfWeek(todayLocal(tz)))}>
            This week
          </Button>
          <Button size="sm" variant="secondary" aria-label="Next week" onClick={() => setWeekStart(addDaysToDate(weekStart, 7))}>
            →
          </Button>
        </div>
      </div>
      {bookings.isPending ? (
        <LoadingState />
      ) : bookings.isError ? (
        <ErrorState error={bookings.error} onRetry={() => void bookings.refetch()} />
      ) : bookings.data.items.length === 0 ? (
        <EmptyState title="No booking this week" />
      ) : (
        days.map((day) => {
          const items = bookings.data.items
            .filter((b) => fmt(b.startTime, 'yyyy-MM-dd', tz) === day)
            .sort((a, b) => a.startTime.localeCompare(b.startTime));
          if (items.length === 0) return null;
          return (
            <section key={day}>
              <h4 className="eyebrow mb-2 border-b border-rule pb-1">{fmt(localToUtc(day, 720, tz), 'EEEE d MMMM', tz)}</h4>
              <ul className="flex flex-col gap-2">
                {items.map((b) => (
                  <BookingTicket key={b.id} booking={{ ...b, resourceName: b.resourceName ?? resource.name }} showUser>
                    <DecisionButtons booking={{ ...b, resourceName: resource.name }} />
                  </BookingTicket>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}

function DetailsTab({ resource }: { resource: ResourceDetail }) {
  const update = useUpdateResource(resource.id);
  const deactivate = useDeactivateResource();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex flex-col gap-8">
      <ResourceForm resource={resource} submitLabel="Save changes" onSubmit={(v) => update.mutateAsync(v)} />
      <section className="border-t-2 border-ink pt-6">
        <h3 className="mb-2 text-xl">Availability for booking</h3>
        {resource.isActive ? (
          <>
            <p className="mb-3 text-sm text-ink-2">
              Deactivating hides the resource from the catalogue and blocks new bookings. Existing bookings are kept.
            </p>
            <Button variant="danger" onClick={() => setConfirm(true)}>
              Deactivate resource
            </Button>
          </>
        ) : (
          <>
            <p className="mb-3 text-sm text-ink-2">This resource is inactive.</p>
            <Button
              variant="secondary"
              busy={update.isPending}
              onClick={() =>
                update.mutateAsync({ isActive: true }).then(
                  () => toast({ tone: 'success', title: 'Resource reactivated' }),
                  (e) => toast({ tone: 'error', title: 'Failed', body: errorMessage(e) }),
                )
              }
            >
              Reactivate
            </Button>
          </>
        )}
      </section>
      <ConfirmDialog
        open={confirm}
        title={`Deactivate ${resource.name}?`}
        confirmLabel="Deactivate"
        busy={deactivate.isPending}
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          try {
            await deactivate.mutateAsync(resource.id);
            toast({ tone: 'success', title: 'Resource deactivated' });
          } catch (e) {
            toast({ tone: 'error', title: 'Failed', body: errorMessage(e) });
          }
          setConfirm(false);
        }}
      >
        <p>Members will no longer be able to book it.</p>
      </ConfirmDialog>
    </div>
  );
}

export function ManageResourcePage() {
  const { id } = useParams();
  const { me } = useAuth();
  const resource = useResource(id);
  const [tab, setTab] = useState<TabKey>('schedule');

  if (resource.isPending) return <LoadingState />;
  if (resource.isError) return <ErrorState error={resource.error} onRetry={() => void resource.refetch()} />;
  const r = resource.data;
  if (!r.canManage) return <EmptyState title="You do not manage this resource" />;

  const tabs: { value: TabKey; label: string }[] = [
    { value: 'schedule', label: 'Schedule' },
    { value: 'details', label: 'Details & rules' },
    { value: 'hours', label: 'Opening hours' },
    { value: 'photos', label: 'Photos' },
    { value: 'blackouts', label: 'Unavailability' },
  ];
  if (isAdmin(me)) tabs.push({ value: 'managers', label: 'Managers' });

  return (
    <>
      <PageHeader eyebrow={`Manage · ${r.category.name}`} title={r.name}>
        {!r.isActive && <Tag tone="signal">Inactive</Tag>}
        <Link to={`/resources/${r.id}`} className="border border-ink bg-card px-3 py-2 text-sm font-bold hover:bg-paper-2">
          Public page
        </Link>
      </PageHeader>
      <Tabs label="Resource sections" tabs={tabs} value={tab} onChange={setTab} />
      <div role="tabpanel">
        {tab === 'schedule' && <Schedule resource={r} />}
        {tab === 'details' && <DetailsTab resource={r} />}
        {tab === 'hours' && <OpeningHoursEditor key={r.openingHours.length} resource={r} />}
        {tab === 'photos' && <ImagesEditor resource={r} />}
        {tab === 'blackouts' && <BlackoutsEditor resource={r} />}
        {tab === 'managers' && <ManagersEditor resource={r} />}
      </div>
    </>
  );
}
