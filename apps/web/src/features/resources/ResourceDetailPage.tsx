// Resource details (section 6.1 item 3, FR-12): photos, description, rules,
// opening hours, weekly availability and the "Book" action.
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { ErrorState, LoadingState, Notice, Tag } from '../../components/ui';
import { WEEKDAYS, durationLabel, fmtDateTime, startOfWeek, todayLocal } from '../../lib/time';
import type { ResourceDetail } from '../../lib/types';
import { useAuth } from '../auth/AuthProvider';
import { BookingForm } from '../bookings/BookingForm';
import { useBlackouts, useResource } from '../queries';
import { WeekTimeline } from './WeekTimeline';

function Rules({ resource }: { resource: ResourceDetail }) {
  const rows: [string, string][] = [
    ['Approval', resource.approvalMode === 'auto' ? 'Confirmed instantly' : 'Manager approval'],
    ['Time slots', `${resource.slotMinutes} min`],
    ['Duration', `${durationLabel(resource.minDurationMinutes)} – ${durationLabel(resource.maxDurationMinutes)}`],
    ['Book ahead', `Up to ${resource.maxAdvanceDays} days`],
    ['Capacity', `${resource.capacity} ${resource.capacity === 1 ? 'person' : 'people'}`],
  ];
  return (
    <dl className="divide-y divide-rule border border-ink bg-card">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 px-4 py-2.5 text-sm">
          <dt className="eyebrow self-center">{k}</dt>
          <dd className="text-right font-bold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Hours({ resource }: { resource: ResourceDetail }) {
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <table className="w-full border border-ink bg-card text-sm">
      <caption className="eyebrow px-4 py-2 text-left">Opening hours ({resource.timezone})</caption>
      <tbody className="divide-y divide-rule">
        {order.map((d) => {
          const windows = resource.openingHours.filter((w) => w.weekday === d);
          return (
            <tr key={d}>
              <th scope="row" className="px-4 py-2 text-left font-bold">
                {WEEKDAYS[d]}
              </th>
              <td className="tabular px-4 py-2 text-right">
                {windows.length ? windows.map((w) => `${w.opensAt}–${w.closesAt}`).join(', ') : <span className="text-ink-3">Closed</span>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function ResourceDetailPage() {
  const { id } = useParams();
  const { session, me } = useAuth();
  const location = useLocation();
  const resource = useResource(id);
  const blackouts = useBlackouts(id);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayLocal()));
  const [day, setDay] = useState<string | null>(null);

  if (resource.isPending) return <LoadingState label="Loading resource…" />;
  if (resource.isError) return <ErrorState error={resource.error} onRetry={() => void resource.refetch()} />;
  const r = resource.data;
  const [cover, ...rest] = r.images;

  return (
    <article className="flex flex-col gap-10">
      <nav aria-label="Breadcrumb" className="text-sm text-ink-3">
        <Link to="/resources" className="hover:text-ink">Catalogue</Link> / <span>{r.category.name}</span>
      </nav>

      <header className="grid gap-8 lg:grid-cols-[1.15fr_1fr] animate-rise">
        <div className="flex flex-col gap-3">
          <div className="relative aspect-[4/3] overflow-hidden border-2 border-ink bg-paper-2 shadow-[8px_8px_0_0_var(--color-ink)]">
            {cover ? (
              <img src={cover.url} alt={`Photo of ${r.name}`} className="h-full w-full object-cover" />
            ) : (
              <div className="hatch flex h-full items-center justify-center">
                <span className="bg-paper px-3 font-display text-7xl font-bold text-ink-3" aria-hidden>{r.name.slice(0, 1)}</span>
              </div>
            )}
          </div>
          {rest.length > 0 && (
            <div className="grid grid-cols-2 gap-3">
              {rest.map((img, i) => (
                <img key={img.id} src={img.url} alt={`Photo ${i + 2} of ${r.name}`} className="aspect-[4/3] w-full border border-ink object-cover" />
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-5">
          <div>
            <p className="eyebrow mb-2">{r.category.name}</p>
            <h1 className="text-5xl font-semibold leading-[0.95] sm:text-6xl">{r.name}</h1>
            <p className="mt-3 text-lg text-ink-2">{r.location}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {r.approvalMode === 'manual' ? <Tag tone="wait">Needs approval</Tag> : <Tag tone="free">Instant booking</Tag>}
            {!r.isActive && <Tag tone="signal">Inactive</Tag>}
          </div>
          {r.description && <p className="max-w-prose whitespace-pre-line leading-relaxed">{r.description}</p>}
          <Rules resource={r} />
          {r.canManage && (
            <Link to={`/manage/resources/${r.id}`} className="self-start font-bold text-signal underline">
              Manage this resource →
            </Link>
          )}
        </div>
      </header>

      <div className="grid gap-8 lg:grid-cols-[1fr_20rem] [&>*]:min-w-0">
        <WeekTimeline
          resource={r}
          weekStart={weekStart}
          onWeekChange={setWeekStart}
          onPickDay={r.isActive ? setDay : undefined}
          selectedDay={day ?? undefined}
        />
        <div className="flex flex-col gap-6">
          <Hours resource={r} />
          {blackouts.data && blackouts.data.length > 0 && (
            <section className="border border-signal bg-signal-soft p-4 text-sm">
              <h2 className="eyebrow mb-2 !text-signal">Upcoming unavailability</h2>
              <ul className="space-y-1">
                {blackouts.data.slice(0, 5).map((b) => (
                  <li key={b.id}>
                    <span className="tabular">{fmtDateTime(b.startTime)} → {fmtDateTime(b.endTime)}</span> · {b.reason}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      <section aria-labelledby="book-heading" className="border-2 border-ink bg-card p-5 sm:p-8">
        <h2 id="book-heading" className="mb-1 text-3xl">Book</h2>
        {!r.isActive ? (
          <Notice tone="warn">This resource is inactive and cannot be booked.</Notice>
        ) : !session ? (
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <p className="text-ink-2">Sign in to book this resource.</p>
            <Link
              to="/sign-in"
              state={{ from: location.pathname }}
              className="border border-ink bg-ink px-4 py-2.5 font-bold text-paper shadow-[3px_3px_0_0_var(--color-signal)] hover:bg-signal"
            >
              Sign in to book
            </Link>
          </div>
        ) : me?.accountStatus === 'suspended' ? (
          <Notice tone="error">Your account is suspended. You cannot create bookings.</Notice>
        ) : !day ? (
          <p className="mt-2 text-ink-2">Pick a day in the weekly calendar above to see its free slots.</p>
        ) : (
          <div className="mt-4">
            <BookingForm resource={r} date={day} />
          </div>
        )}
      </section>
    </article>
  );
}
