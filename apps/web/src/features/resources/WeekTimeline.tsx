// Weekly availability calendar (FR-12, FR-25): one timeline per day with
// free, busy (hatched), blackout and closed segments. No identities (FR-30).
import { useMemo } from 'react';
import { Button, ErrorState, LoadingState, cx } from '../../components/ui';
import type { ResourceDetail } from '../../lib/types';
import {
  addDaysToDate,
  fmt,
  fmtTime,
  localToUtc,
  minutesToTime,
  startOfWeek,
  timeToMinutes,
  todayLocal,
  weekdayOf,
} from '../../lib/time';
import { useAvailability } from '../queries';

interface Props {
  resource: ResourceDetail;
  weekStart: string;
  onWeekChange: (weekStart: string) => void;
  onPickDay?: (date: string) => void;
  selectedDay?: string;
}

export function WeekTimeline({ resource, weekStart, onWeekChange, onPickDay, selectedDay }: Props) {
  const tz = resource.timezone;
  const from = localToUtc(weekStart, 0, tz).toISOString();
  const to = localToUtc(addDaysToDate(weekStart, 7), 0, tz).toISOString();
  const availability = useAvailability(resource.id, from, to);

  const [dayStart, dayEnd] = useMemo(() => {
    if (resource.openingHours.length === 0) return [8 * 60, 20 * 60];
    return [
      Math.min(...resource.openingHours.map((w) => timeToMinutes(w.opensAt))),
      Math.max(...resource.openingHours.map((w) => timeToMinutes(w.closesAt))),
    ];
  }, [resource.openingHours]);
  const span = Math.max(dayEnd - dayStart, 60);
  const today = todayLocal(tz);

  const hourMarks: number[] = [];
  for (let m = Math.ceil(dayStart / 60) * 60; m <= dayEnd; m += 60) hourMarks.push(m);

  function segments(date: string, periods: { startTime: string; endTime: string }[]) {
    const dayFrom = localToUtc(date, dayStart, tz).getTime();
    const minutes = (iso: string) => (new Date(iso).getTime() - dayFrom) / 60_000;
    return periods
      .map((p) => ({ a: Math.max(0, minutes(p.startTime)), b: Math.min(span, minutes(p.endTime)), p }))
      .filter((s) => s.b > s.a);
  }

  return (
    <section aria-labelledby="week-heading" className="border border-ink bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink px-4 py-3">
        <h2 id="week-heading" className="text-xl">
          Week of {fmt(localToUtc(weekStart, 12 * 60, tz), 'd MMMM yyyy', tz)}
        </h2>
        <div className="flex gap-1">
          <Button size="sm" variant="secondary" onClick={() => onWeekChange(addDaysToDate(weekStart, -7))} aria-label="Previous week">
            ←
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onWeekChange(startOfWeek(today))}>
            Today
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onWeekChange(addDaysToDate(weekStart, 7))} aria-label="Next week">
            →
          </Button>
        </div>
      </div>

      {availability.isPending ? (
        <div className="p-4"><LoadingState label="Loading availability…" /></div>
      ) : availability.isError ? (
        <div className="p-4"><ErrorState error={availability.error} onRetry={() => void availability.refetch()} /></div>
      ) : (
        <div className="overflow-x-auto px-4 pb-4 pt-2">
          <div className="min-w-[36rem]">
            <div className="relative ml-24 h-6" aria-hidden>
              {hourMarks.map((m) => (
                <span
                  key={m}
                  className="tabular absolute -translate-x-1/2 text-[0.65rem] text-ink-3"
                  style={{ left: `${((m - dayStart) / span) * 100}%` }}
                >
                  {minutesToTime(m)}
                </span>
              ))}
            </div>
            <ol className="flex flex-col gap-1.5">
              {Array.from({ length: 7 }, (_, i) => addDaysToDate(weekStart, i)).map((date) => {
                const isPast = date < today;
                const open = segments(date, availability.data.open);
                const busy = segments(date, availability.data.busy);
                const blackouts = segments(date, availability.data.blackouts);
                const closedAllDay = !resource.openingHours.some((w) => w.weekday === weekdayOf(date));
                const label = fmt(localToUtc(date, 12 * 60, tz), 'EEE d', tz);
                const summary = closedAllDay
                  ? 'closed'
                  : `${busy.length} busy period${busy.length === 1 ? '' : 's'}${blackouts.length ? ', unavailable periods' : ''}`;
                return (
                  <li key={date} className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!onPickDay || isPast || closedAllDay}
                      onClick={() => onPickDay?.(date)}
                      aria-pressed={selectedDay === date}
                      aria-label={`${label}: ${summary}${onPickDay && !isPast && !closedAllDay ? '. Choose this day' : ''}`}
                      className={cx(
                        'tabular w-22 shrink-0 border px-2 py-1.5 text-left text-xs font-bold uppercase',
                        selectedDay === date ? 'border-signal bg-signal text-paper' : 'border-rule',
                        date === today && selectedDay !== date && 'border-ink',
                        onPickDay && !isPast && !closedAllDay ? 'hover:border-ink' : 'cursor-default opacity-60',
                      )}
                    >
                      {label}
                    </button>
                    <div className={cx('relative h-8 flex-1 border border-rule', closedAllDay ? 'hatch bg-paper-2' : 'bg-paper-2')}>
                      {open.map((s, idx) => (
                        <span
                          key={`o${idx}`}
                          className="absolute inset-y-0 bg-free-soft"
                          style={{ left: `${(s.a / span) * 100}%`, width: `${((s.b - s.a) / span) * 100}%` }}
                        />
                      ))}
                      {busy.map((s, idx) => (
                        <span
                          key={`b${idx}`}
                          title={`Busy ${fmtTime(s.p.startTime, tz)}–${fmtTime(s.p.endTime, tz)}`}
                          className="hatch absolute inset-y-0 border-x border-ink bg-card"
                          style={{ left: `${(s.a / span) * 100}%`, width: `${((s.b - s.a) / span) * 100}%` }}
                        />
                      ))}
                      {blackouts.map((s, idx) => (
                        <span
                          key={`x${idx}`}
                          title={`Unavailable ${fmtTime(s.p.startTime, tz)}–${fmtTime(s.p.endTime, tz)}`}
                          className="hatch-signal absolute inset-y-0 border-x border-signal bg-signal-soft"
                          style={{ left: `${(s.a / span) * 100}%`, width: `${((s.b - s.a) / span) * 100}%` }}
                        />
                      ))}
                      {isPast && <span className="absolute inset-0 bg-paper/60" aria-hidden />}
                    </div>
                  </li>
                );
              })}
            </ol>
            <ul className="mt-4 flex flex-wrap gap-4 text-xs text-ink-2" aria-label="Legend">
              <li className="flex items-center gap-1.5"><span className="inline-block h-3 w-5 border border-rule bg-free-soft" />Free</li>
              <li className="flex items-center gap-1.5"><span className="hatch inline-block h-3 w-5 border border-ink" />Booked</li>
              <li className="flex items-center gap-1.5"><span className="hatch-signal inline-block h-3 w-5 border border-signal" />Unavailable</li>
              <li className="flex items-center gap-1.5"><span className="inline-block h-3 w-5 border border-rule bg-paper-2" />Closed</li>
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
