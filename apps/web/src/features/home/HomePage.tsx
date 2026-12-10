// Home (section 6.1 item 1): what the platform does, categories, entry points.
import { Link } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { useCategories, useResources } from '../queries';
import { ResourceCard } from '../resources/ResourceCard';
import { TZ, fmt } from '../../lib/time';

const BOARD = [
  ['08:00', 'Study Room A', 'Free', 'free'],
  ['09:30', 'Tennis Court 2', 'Booked', 'busy'],
  ['11:00', 'Physics Lab Scope', 'Approval', 'wait'],
  ['13:00', 'Projector #4', 'Free', 'free'],
  ['15:30', 'Seminar Room 3', 'Closed', 'closed'],
] as const;

const tone = {
  free: 'bg-free-soft text-free border-free',
  busy: 'hatch text-ink border-ink',
  wait: 'bg-wait-soft text-wait border-wait',
  closed: 'bg-paper-2 text-ink-3 border-rule',
};

export function HomePage() {
  const { session } = useAuth();
  const categories = useCategories();
  const featured = useResources({ pageSize: 3 });

  return (
    <div className="flex flex-col gap-20">
      <section className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
        <div className="animate-rise">
          <p className="eyebrow mb-4">Campus Resource Reservation</p>
          <h1 className="text-[clamp(2.8rem,7vw,5.5rem)] font-semibold leading-[0.92] tracking-tight">
            Book the room.
            <br />
            <em className="font-normal text-signal">Skip the clash.</em>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-ink-2">
            Study rooms, lab equipment, sports courts and projectors in one live timetable. Two people can never hold
            the same slot — the database itself guarantees it.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/resources"
              className="border border-ink bg-ink px-5 py-3 font-bold text-paper shadow-[4px_4px_0_0_var(--color-signal)] transition-all hover:bg-signal hover:shadow-[4px_4px_0_0_var(--color-ink)]"
            >
              Browse resources →
            </Link>
            {!session && (
              <Link to="/register" className="border border-ink bg-card px-5 py-3 font-bold hover:bg-paper-2">
                Create an account
              </Link>
            )}
          </div>
        </div>

        <figure
          aria-label="Example departures-style board"
          className="animate-rise border-2 border-ink bg-card shadow-[10px_10px_0_0_var(--color-ink)] [animation-delay:120ms]"
        >
          <div className="flex items-center justify-between border-b-2 border-ink bg-ink px-4 py-2 text-paper">
            <span className="tabular text-xs uppercase tracking-[0.2em]">Today · {fmt(new Date(), 'EEE d MMM')}</span>
            <span className="tabular text-xs">{TZ}</span>
          </div>
          <ul className="divide-y divide-rule">
            {BOARD.map(([time, name, label, t], i) => (
              <li
                key={time}
                className="grid animate-rise grid-cols-[4rem_1fr_auto] items-center gap-3 px-4 py-3"
                style={{ animationDelay: `${200 + i * 70}ms` }}
              >
                <span className="tabular font-bold">{time}</span>
                <span className="truncate">{name}</span>
                <span className={`tabular border px-2 py-0.5 text-[0.7rem] uppercase tracking-wider ${tone[t]}`}>
                  <span className={t === 'busy' ? 'bg-card px-0.5' : ''}>{label}</span>
                </span>
              </li>
            ))}
          </ul>
        </figure>
      </section>

      <section aria-labelledby="how-heading" className="grid gap-0 border-y-2 border-ink md:grid-cols-3">
        <h2 id="how-heading" className="sr-only">How it works</h2>
        {[
          ['01', 'Find', 'Filter by category, capacity, or a time you need free.'],
          ['02', 'Pick slots', 'Busy periods are hatched; closed hours are greyed out.'],
          ['03', 'Show up', 'Check in on time — unused bookings are released for others.'],
        ].map(([n, title, text], i) => (
          <div key={n} className={`p-6 ${i > 0 ? 'border-t-2 border-ink md:border-l-2 md:border-t-0' : ''}`}>
            <p className="tabular text-sm text-signal">{n}</p>
            <h3 className="mt-1 text-2xl">{title}</h3>
            <p className="mt-2 text-ink-2">{text}</p>
          </div>
        ))}
      </section>

      {categories.data && categories.data.length > 0 && (
        <section aria-labelledby="cat-heading">
          <h2 id="cat-heading" className="mb-5 text-3xl">Categories</h2>
          <ul className="flex flex-wrap gap-3">
            {categories.data.map((c) => (
              <li key={c.id}>
                <Link
                  to={`/resources?category=${c.id}`}
                  className="inline-flex items-baseline gap-2 border border-ink bg-card px-4 py-2.5 font-bold transition-all hover:-translate-y-0.5 hover:shadow-[3px_3px_0_0_var(--color-ink)]"
                >
                  {c.name}
                  {c.resourceCount !== undefined && <span className="tabular text-xs text-ink-3">{c.resourceCount}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {featured.data && featured.data.items.length > 0 && (
        <section aria-labelledby="featured-heading">
          <div className="mb-5 flex items-baseline justify-between">
            <h2 id="featured-heading" className="text-3xl">On the board</h2>
            <Link to="/resources" className="font-bold text-signal underline">
              All resources
            </Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {featured.data.items.map((r, i) => (
              <ResourceCard key={r.id} resource={r} index={i} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
