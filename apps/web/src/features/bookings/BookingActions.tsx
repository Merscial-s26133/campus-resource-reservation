// Member actions on a booking: cancel (FR-27), edit purpose/attendees (FR-28),
// check in (FR-34). Destructive actions ask for confirmation (section 6.5).
import { useState } from 'react';
import { useToast } from '../../components/Toaster';
import { Button, ConfirmDialog, Field, Input, Notice, Textarea } from '../../components/ui';
import { errorMessage } from '../../lib/apiClient';
import type { Booking } from '../../lib/types';
import { fmtRange } from '../../lib/time';
import { useBookingAction, useUpdateBooking } from '../queries';

const CHECKIN_BEFORE_MIN = 10;

export function memberPermissions(b: Booking, graceMinutes = 15, now = new Date()) {
  const start = new Date(b.startTime);
  const active = b.status === 'pending' || b.status === 'confirmed';
  return {
    canCancel: active && start > now,
    canEdit: active && start > now,
    canCheckIn:
      b.status === 'confirmed' &&
      !b.checkedInAt &&
      now.getTime() >= start.getTime() - CHECKIN_BEFORE_MIN * 60_000 &&
      now.getTime() <= start.getTime() + graceMinutes * 60_000,
  };
}

export function BookingActions({
  booking,
  graceMinutes,
  capacity,
}: {
  booking: Booking;
  graceMinutes?: number;
  capacity?: number;
}) {
  const toast = useToast();
  const action = useBookingAction();
  const update = useUpdateBooking();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [editing, setEditing] = useState(false);
  const [purpose, setPurpose] = useState(booking.purpose);
  const [attendees, setAttendees] = useState(booking.attendees);
  const [error, setError] = useState<string | null>(null);
  const perms = memberPermissions(booking, graceMinutes);

  if (!perms.canCancel && !perms.canEdit && !perms.canCheckIn) return null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {perms.canCheckIn && (
          <Button
            size="sm"
            busy={action.isPending && action.variables?.action === 'check-in'}
            onClick={async () => {
              try {
                await action.mutateAsync({ id: booking.id, action: 'check-in' });
                toast({ tone: 'success', title: 'Checked in', body: 'Enjoy your booking.' });
              } catch (e) {
                toast({ tone: 'error', title: 'Check-in failed', body: errorMessage(e) });
              }
            }}
          >
            Check in
          </Button>
        )}
        {perms.canEdit && (
          <Button size="sm" variant="secondary" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
            {editing ? 'Close' : 'Edit details'}
          </Button>
        )}
        {perms.canCancel && (
          <Button size="sm" variant="danger" onClick={() => setConfirmCancel(true)}>
            Cancel booking
          </Button>
        )}
      </div>

      {editing && (
        <form
          className="flex flex-col gap-3 border border-dashed border-rule p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            try {
              await update.mutateAsync({ id: booking.id, purpose: purpose.trim(), attendees });
              setEditing(false);
              toast({ tone: 'success', title: 'Booking updated' });
            } catch (err) {
              setError(errorMessage(err));
            }
          }}
        >
          <Field label="Purpose">
            {(p) => <Textarea {...p} value={purpose} minLength={3} maxLength={300} onChange={(e) => setPurpose(e.target.value)} />}
          </Field>
          <Field label="Attendees" hint={capacity ? `Max ${capacity}` : undefined}>
            {(p) => (
              <Input {...p} type="number" min={1} max={capacity} value={attendees} onChange={(e) => setAttendees(Number(e.target.value))} />
            )}
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
          <p className="text-xs text-ink-3">To change the time, cancel and book again.</p>
          <Button type="submit" size="sm" busy={update.isPending} className="self-start">
            Save
          </Button>
        </form>
      )}

      <ConfirmDialog
        open={confirmCancel}
        title="Cancel this booking?"
        confirmLabel="Cancel booking"
        busy={action.isPending}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={async () => {
          try {
            await action.mutateAsync({ id: booking.id, action: 'cancel' });
            setConfirmCancel(false);
            toast({ tone: 'success', title: 'Booking cancelled', body: 'The slot is free again.' });
          } catch (e) {
            setConfirmCancel(false);
            toast({ tone: 'error', title: 'Cancellation failed', body: errorMessage(e) });
          }
        }}
      >
        <p>
          {booking.resourceName ?? 'Resource'} — {fmtRange(booking.startTime, booking.endTime)}
        </p>
        <p>The time slot will be released immediately.</p>
      </ConfirmDialog>
    </div>
  );
}
