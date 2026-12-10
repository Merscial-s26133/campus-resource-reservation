// Approve / reject pending requests (FR-31, FR-32) and staff cancellation
// with a reason (FR-27).
import { useState } from 'react';
import { useToast } from '../../components/Toaster';
import { Button, ConfirmDialog, Field, Textarea } from '../../components/ui';
import { errorMessage } from '../../lib/apiClient';
import type { Booking } from '../../lib/types';
import { fmtRange } from '../../lib/time';
import { useBookingAction } from '../queries';

type Mode = 'reject' | 'cancel' | null;

export function DecisionButtons({ booking, cancelOnly }: { booking: Booking; cancelOnly?: boolean }) {
  const toast = useToast();
  const action = useBookingAction();
  const [mode, setMode] = useState<Mode>(null);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const reasonError = reason.trim().length < 3 ? 'Give a reason of at least 3 characters.' : undefined;

  async function run(kind: 'approve' | 'reject' | 'cancel', withReason?: string) {
    try {
      await action.mutateAsync({ id: booking.id, action: kind, reason: withReason });
      const titles = { approve: 'Booking approved', reject: 'Booking rejected', cancel: 'Booking cancelled' };
      toast({ tone: 'success', title: titles[kind], body: booking.userDisplayName });
      setMode(null);
      setReason('');
      setTouched(false);
    } catch (e) {
      toast({ tone: 'error', title: 'Action failed', body: errorMessage(e) });
    }
  }

  const pending = booking.status === 'pending';
  const upcoming = new Date(booking.startTime) > new Date();

  return (
    <div className="flex flex-wrap gap-2">
      {!cancelOnly && pending && (
        <>
          <Button size="sm" busy={action.isPending && action.variables?.action === 'approve'} onClick={() => void run('approve')}>
            Approve
          </Button>
          <Button size="sm" variant="danger" onClick={() => setMode('reject')}>
            Reject
          </Button>
        </>
      )}
      {(booking.status === 'confirmed' || (cancelOnly && pending)) && upcoming && (
        <Button size="sm" variant="secondary" onClick={() => setMode('cancel')}>
          Cancel for user
        </Button>
      )}

      <ConfirmDialog
        open={mode !== null}
        title={mode === 'reject' ? 'Reject this request?' : 'Cancel this booking?'}
        confirmLabel={mode === 'reject' ? 'Reject' : 'Cancel booking'}
        busy={action.isPending}
        onCancel={() => {
          setMode(null);
          setTouched(false);
        }}
        onConfirm={() => {
          setTouched(true);
          if (reasonError || !mode) return;
          void run(mode, reason.trim());
        }}
      >
        <p>
          {booking.resourceName} — {fmtRange(booking.startTime, booking.endTime)}
          {booking.userDisplayName ? ` — ${booking.userDisplayName}` : ''}
        </p>
        <Field label="Reason (sent to the member)" error={touched ? reasonError : undefined}>
          {(p) => <Textarea {...p} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />}
        </Field>
      </ConfirmDialog>
    </div>
  );
}
