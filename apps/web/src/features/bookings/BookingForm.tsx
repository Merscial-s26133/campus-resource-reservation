// Booking form (section 6.2 item 5): slot grid that disables busy and closed
// slots, purpose and attendees, live validation of FR-23, zone name visible.
import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useToast } from '../../components/Toaster';
import { Button, Field, Input, LoadingState, Notice, Textarea, cx } from '../../components/ui';
import { ApiError } from '../../lib/apiClient';
import { buildDaySlots, selectRange, selectionProblem, type Slot } from '../../lib/slots';
import type { ResourceDetail } from '../../lib/types';
import { dayBounds, durationLabel, fmt, fmtTime, localToUtc, zoneLabel } from '../../lib/time';
import { useAvailability, useCreateBooking } from '../queries';

const stateStyle: Record<Slot['state'], string> = {
  free: 'border-rule bg-card hover:border-ink hover:bg-free-soft',
  busy: 'hatch border-rule text-ink-3 cursor-not-allowed',
  blackout: 'hatch-signal border-signal/40 text-ink-3 cursor-not-allowed',
  closed: 'bg-paper-2 border-transparent text-ink-3 cursor-not-allowed',
  past: 'bg-paper-2 border-transparent text-ink-3 cursor-not-allowed line-through',
  'too-far': 'bg-paper-2 border-transparent text-ink-3 cursor-not-allowed',
};

const stateLabel: Record<Slot['state'], string> = {
  free: 'free',
  busy: 'booked',
  blackout: 'unavailable',
  closed: 'closed',
  past: 'in the past',
  'too-far': 'too far ahead',
};

export function BookingForm({ resource, date }: { resource: ResourceDetail; date: string }) {
  const tz = resource.timezone;
  const navigate = useNavigate();
  const toast = useToast();
  const { from, to } = dayBounds(date, tz);
  const availability = useAvailability(resource.id, from, to);
  const create = useCreateBooking();

  const [anchor, setAnchor] = useState<number | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const [purpose, setPurpose] = useState('');
  const [attendees, setAttendees] = useState(1);
  const [serverError, setServerError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  // Reset the selection when the day changes.
  const [lastDate, setLastDate] = useState(date);
  if (date !== lastDate) {
    setLastDate(date);
    setAnchor(null);
    setFocus(null);
    setServerError(null);
  }

  const now = new Date();
  // Recomputed when availability refreshes (every minute), so past slots close.
  const slots = useMemo(
    () => buildDaySlots(date, resource, availability.data, new Date(), tz),
    [date, resource, availability.data, tz],
  );

  const selected = anchor === null ? [] : selectRange(slots, anchor, focus ?? anchor);
  const problem = selectionProblem(selected, attendees, resource);
  const purposeProblem = purpose.trim().length < 3 ? 'Purpose must be at least 3 characters.' : null;

  function pick(index: number) {
    setServerError(null);
    if (anchor === null || focus !== null) {
      setAnchor(index);
      setFocus(null);
    } else {
      setFocus(index);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (problem || purposeProblem || selected.length === 0) return;
    const first = selected[0]!;
    const last = selected[selected.length - 1]!;
    try {
      const booking = await create.mutateAsync({
        resourceId: resource.id,
        startTime: first.start.toISOString(),
        endTime: last.end.toISOString(),
        purpose: purpose.trim(),
        attendees,
      });
      toast({
        tone: 'success',
        title: booking.status === 'confirmed' ? 'Booking confirmed' : 'Request sent for approval',
        body: `${resource.name}, ${fmtTime(booking.startTime, tz)}–${fmtTime(booking.endTime, tz)}`,
      });
      navigate(`/bookings/${booking.id}`);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'BOOKING_OVERLAP') {
        setServerError('Someone just booked part of this period. The grid has been refreshed — please choose again.');
        setAnchor(null);
        setFocus(null);
        void availability.refetch();
      } else {
        setServerError(error instanceof Error ? error.message : 'Booking failed.');
      }
    }
  }

  const first = selected[0];
  const last = selected[selected.length - 1];

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5" aria-label="Book this resource">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-display text-xl">{fmt(localToUtc(date, 12 * 60, tz), 'EEEE d MMMM', tz)}</p>
        <p className="tabular text-xs text-ink-3">Time zone: {zoneLabel(tz, now)}</p>
      </div>

      {availability.isPending ? (
        <LoadingState label="Loading free slots…" />
      ) : slots.length === 0 ? (
        <Notice tone="warn">The resource is closed on this day.</Notice>
      ) : (
        <fieldset>
          <legend className="mb-2 text-sm font-bold">
            Choose the first slot, then the last slot <span className="font-normal text-ink-3">({resource.slotMinutes}-minute slots)</span>
          </legend>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-6">
            {slots.map((slot, index) => {
              const inSelection = selected.includes(slot);
              const disabled = slot.state !== 'free';
              return (
                <button
                  key={slot.minutes}
                  type="button"
                  disabled={disabled}
                  onClick={() => pick(index)}
                  aria-pressed={inSelection}
                  aria-label={`${fmtTime(slot.start, tz)} to ${fmtTime(slot.end, tz)}, ${stateLabel[slot.state]}`}
                  className={cx(
                    'tabular border px-1 py-2 text-sm transition-colors',
                    inSelection ? 'border-ink bg-ink font-bold text-paper' : stateStyle[slot.state],
                  )}
                >
                  {fmtTime(slot.start, tz)}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {first && last && (
        <div className="ticket flex items-center gap-4 py-3 pl-4 pr-4" aria-live="polite">
          <div className="w-16 text-center">
            <p className="eyebrow">Slot</p>
            <p className="tabular text-lg font-bold">{selected.length}×</p>
          </div>
          <div className="pl-6">
            <p className="tabular text-xl font-bold">
              {fmtTime(first.start, tz)} → {fmtTime(last.end, tz)}
            </p>
            <p className="text-sm text-ink-2">{durationLabel((last.end.getTime() - first.start.getTime()) / 60_000)}</p>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <Field label="Purpose" error={touched ? (purposeProblem ?? undefined) : undefined} hint="Visible to you and the resource managers only.">
          {(p) => <Textarea {...p} maxLength={300} value={purpose} onChange={(e) => setPurpose(e.target.value)} className="min-h-20" />}
        </Field>
        <Field label="Attendees" hint={`Max ${resource.capacity}`}>
          {(p) => (
            <Input
              {...p}
              type="number"
              min={1}
              max={resource.capacity}
              value={attendees}
              onChange={(e) => setAttendees(Number(e.target.value))}
            />
          )}
        </Field>
      </div>

      {(touched || selected.length > 0) && problem && <Notice tone="warn">{problem}</Notice>}
      {serverError && <Notice tone="error">{serverError}</Notice>}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={create.isPending} disabled={selected.length === 0}>
          {resource.approvalMode === 'manual' ? 'Request booking' : 'Book now'}
        </Button>
        {resource.approvalMode === 'manual' && (
          <p className="text-sm text-ink-2">A manager must approve this request before it is confirmed.</p>
        )}
      </div>
    </form>
  );
}
