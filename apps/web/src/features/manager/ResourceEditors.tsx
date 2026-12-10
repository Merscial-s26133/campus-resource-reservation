// Opening hours (FR-16), photos (FR-17), blackouts (FR-18, FR-19) and
// manager assignment (FR-43).
import { useRef, useState, type FormEvent } from 'react';
import { useToast } from '../../components/Toaster';
import { Button, ConfirmDialog, EmptyState, Field, Input, Notice, Select, Textarea, cx } from '../../components/ui';
import { ApiError, errorMessage } from '../../lib/apiClient';
import { WEEKDAYS, fmtDateTime, fmtRange, isoToLocalInput, localInputToIso, zoneLabel } from '../../lib/time';
import type { OpeningWindow, ResourceDetail } from '../../lib/types';
import {
  useBlackouts,
  useCreateBlackout,
  useDeleteBlackout,
  useImageDelete,
  useImageUpload,
  useManagerAssignment,
  useOpeningHours,
  useUsers,
} from '../queries';

// --------------------------------------------------------------- Opening hours
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export function OpeningHoursEditor({ resource }: { resource: ResourceDetail }) {
  const save = useOpeningHours(resource.id);
  const toast = useToast();
  const [rows, setRows] = useState<OpeningWindow[]>(() =>
    [...resource.openingHours].sort((a, b) => ORDER.indexOf(a.weekday) - ORDER.indexOf(b.weekday) || a.opensAt.localeCompare(b.opensAt)),
  );
  const [error, setError] = useState<string | null>(null);

  const problems = rows.map((r) => (r.closesAt !== '24:00' && r.closesAt <= r.opensAt ? 'Closing must be after opening' : null));
  const set = (i: number, patch: Partial<OpeningWindow>) => setRows((all) => all.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        if (problems.some(Boolean)) return;
        try {
          await save.mutateAsync(rows);
          toast({ tone: 'success', title: 'Opening hours saved' });
        } catch (err) {
          setError(errorMessage(err));
        }
      }}
    >
      <p className="text-sm text-ink-2">
        Times are in {zoneLabel(resource.timezone)}. A day can have several windows; use 24:00 for midnight. Days without a window are closed.
      </p>
      {rows.length === 0 && <EmptyState title="Closed every day">Add a window to open the resource.</EmptyState>}
      <ul className="flex flex-col gap-2">
        {rows.map((row, i) => (
          <li key={i} className="flex flex-wrap items-end gap-2 border border-rule bg-card p-3">
            <label className="flex flex-col gap-1 text-xs font-bold">
              Day
              <Select value={row.weekday} onChange={(e) => set(i, { weekday: Number(e.target.value) })} className="w-36">
                {ORDER.map((d) => (
                  <option key={d} value={d}>
                    {WEEKDAYS[d]}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold">
              Opens
              <Input type="time" step={900} value={row.opensAt} onChange={(e) => set(i, { opensAt: e.target.value })} className="w-32" />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold">
              Closes
              <Input
                value={row.closesAt}
                onChange={(e) => set(i, { closesAt: e.target.value })}
                pattern="(([01]\d|2[0-3]):[0-5]\d|24:00)"
                placeholder="HH:mm"
                className="tabular w-24"
                aria-invalid={problems[i] ? true : undefined}
              />
            </label>
            <Button size="sm" variant="ghost" onClick={() => setRows((all) => all.filter((_, j) => j !== i))} aria-label={`Remove ${WEEKDAYS[row.weekday]} window`}>
              Remove
            </Button>
            {problems[i] && <p className="w-full text-sm font-bold text-signal">{problems[i]}</p>}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setRows((all) => [...all, { weekday: 1, opensAt: '08:00', closesAt: '18:00' }])}>
          + Add window
        </Button>
        <Button type="submit" busy={save.isPending}>
          Save hours
        </Button>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
    </form>
  );
}

// ---------------------------------------------------------------------- Photos
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function ImagesEditor({ resource }: { resource: ResourceDetail }) {
  const upload = useImageUpload(resource.id);
  const remove = useImageDelete(resource.id);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const full = resource.images.length >= 3;

  async function onFile(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!TYPES.includes(file.type)) return setError('Use a JPEG, PNG or WebP image.');
    if (file.size > MAX_BYTES) return setError('The image must be 5 MB or smaller.');
    try {
      await upload.mutateAsync(file);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-2">Up to 3 photos, JPEG, PNG or WebP, 5 MB each. The first one is the cover.</p>
      <ul className="grid gap-4 sm:grid-cols-3">
        {resource.images.map((img, i) => (
          <li key={img.id} className="flex flex-col border border-ink bg-card">
            <img src={img.url} alt={`Photo ${i + 1} of ${resource.name}`} className="aspect-[4/3] w-full object-cover" />
            <div className="flex items-center justify-between px-3 py-2">
              <span className="eyebrow">{i === 0 ? 'Cover' : `Photo ${i + 1}`}</span>
              <Button size="sm" variant="ghost" busy={remove.isPending && remove.variables === img.id} onClick={() => remove.mutate(img.id)}>
                Delete
              </Button>
            </div>
          </li>
        ))}
        {!full && (
          <li>
            <label
              className={cx(
                'hatch flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-2 border-2 border-dashed border-ink text-center',
                upload.isPending && 'opacity-60',
              )}
            >
              <span className="bg-paper px-2 font-bold">{upload.isPending ? 'Uploading…' : '+ Add photo'}</span>
              <input
                ref={input}
                type="file"
                accept={TYPES.join(',')}
                className="sr-only"
                disabled={upload.isPending}
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
            </label>
          </li>
        )}
      </ul>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}

// ------------------------------------------------------------------- Blackouts
interface Conflict {
  id: string;
  startTime: string;
  endTime: string;
  status: string;
}

export function BlackoutsEditor({ resource }: { resource: ResourceDetail }) {
  const blackouts = useBlackouts(resource.id);
  const create = useCreateBlackout(resource.id);
  const del = useDeleteBlackout(resource.id);
  const toast = useToast();
  const tz = resource.timezone;
  const [start, setStart] = useState(() => isoToLocalInput(new Date(Date.now() + 86_400_000).toISOString(), tz).slice(0, 11) + '08:00');
  const [end, setEnd] = useState(() => isoToLocalInput(new Date(Date.now() + 86_400_000).toISOString(), tz).slice(0, 11) + '18:00');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<Conflict[] | null>(null);
  const [toDelete, setToDelete] = useState<string | null>(null);

  const formProblem = !start || !end ? 'Choose a start and an end.' : end <= start ? 'End must be after start.' : reason.trim().length < 3 ? 'Give a reason.' : null;

  async function submit(confirm: boolean) {
    setError(null);
    try {
      const res = await create.mutateAsync({
        startTime: localInputToIso(start, tz),
        endTime: localInputToIso(end, tz),
        reason: reason.trim(),
        confirm,
      });
      setConflicts(null);
      setReason('');
      toast({
        tone: 'success',
        title: 'Unavailability added',
        body: res.cancelledCount ? `${res.cancelledCount} booking(s) cancelled and notified.` : undefined,
      });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'BLACKOUT_CONFLICT') {
        setConflicts(e.details as Conflict[]);
      } else {
        setError(errorMessage(e));
      }
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (formProblem) return setError(formProblem);
    void submit(false);
  }

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4 border border-ink bg-card p-5">
        <h3 className="text-xl">Add an unavailability</h3>
        <p className="text-xs text-ink-3">Times in {zoneLabel(tz)}.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="From">{(p) => <Input {...p} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
          <Field label="To">{(p) => <Input {...p} type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
        </div>
        <Field label="Reason" hint="Shown to members and sent to anyone whose booking is cancelled.">
          {(p) => <Textarea {...p} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" busy={create.isPending && !conflicts} className="self-start">
          Add unavailability
        </Button>
      </form>

      <section>
        <h3 className="mb-3 text-xl">Upcoming</h3>
        {blackouts.isPending ? null : !blackouts.data?.length ? (
          <EmptyState title="None planned" />
        ) : (
          <ul className="divide-y divide-rule border border-ink bg-card">
            {blackouts.data.map((b) => (
              <li key={b.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div>
                  <p className="tabular text-sm font-bold">
                    {fmtDateTime(b.startTime, tz)} → {fmtDateTime(b.endTime, tz)}
                  </p>
                  <p className="text-sm text-ink-2">{b.reason}</p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setToDelete(b.id)}>
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={!!conflicts}
        title={`${conflicts?.length ?? 0} booking(s) overlap this period`}
        confirmLabel="Cancel them and add"
        busy={create.isPending}
        onCancel={() => setConflicts(null)}
        onConfirm={() => void submit(true)}
      >
        <p>These bookings will be cancelled and their owners notified with your reason:</p>
        <ul className="tabular max-h-48 list-inside list-disc overflow-auto">
          {conflicts?.map((c) => (
            <li key={c.id}>
              {fmtRange(c.startTime, c.endTime, tz)} ({c.status})
            </li>
          ))}
        </ul>
      </ConfirmDialog>

      <ConfirmDialog
        open={!!toDelete}
        title="Delete this unavailability?"
        confirmLabel="Delete"
        busy={del.isPending}
        onCancel={() => setToDelete(null)}
        onConfirm={async () => {
          try {
            if (toDelete) await del.mutateAsync(toDelete);
          } catch (e) {
            toast({ tone: 'error', title: 'Delete failed', body: errorMessage(e) });
          }
          setToDelete(null);
        }}
      >
        <p>Bookings cancelled because of it are not restored.</p>
      </ConfirmDialog>
    </div>
  );
}

// -------------------------------------------------------------------- Managers
export function ManagersEditor({ resource }: { resource: ResourceDetail }) {
  const [q, setQ] = useState('');
  const users = useUsers({ q: q || undefined, status: 'active' });
  const assign = useManagerAssignment(resource.id);
  const toast = useToast();
  const managers = resource.managers ?? [];

  async function run(userId: string, remove?: boolean) {
    try {
      await assign.mutateAsync({ userId, remove });
    } catch (e) {
      toast({ tone: 'error', title: 'Update failed', body: errorMessage(e) });
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section>
        <h3 className="mb-3 text-xl">Assigned managers</h3>
        {managers.length === 0 ? (
          <EmptyState title="No manager">Approval requests go to administrators.</EmptyState>
        ) : (
          <ul className="divide-y divide-rule border border-ink bg-card">
            {managers.map((m) => (
              <li key={m.id} className="flex items-center justify-between px-4 py-3">
                <span className="font-bold">{m.displayName}</span>
                <Button size="sm" variant="ghost" onClick={() => void run(m.id, true)}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h3 className="mb-3 text-xl">Add a manager</h3>
        <Field label="Search users" hint="Members become managers when assigned.">
          {(p) => <Input {...p} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or email" />}
        </Field>
        <ul className="mt-3 divide-y divide-rule border border-rule bg-card">
          {users.data?.items
            .filter((u) => !managers.some((m) => m.id === u.id))
            .slice(0, 8)
            .map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span>
                  <span className="block font-bold">{u.displayName}</span>
                  <span className="text-xs text-ink-3">
                    {u.email} · {u.role}
                  </span>
                </span>
                <Button size="sm" variant="secondary" onClick={() => void run(u.id)} disabled={assign.isPending}>
                  Assign
                </Button>
              </li>
            ))}
        </ul>
      </section>
    </div>
  );
}
