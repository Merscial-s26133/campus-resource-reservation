// Resource catalogue (section 6.1 item 2, FR-08 .. FR-11).
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Button, EmptyState, ErrorState, Field, Input, LoadingState, PageHeader, Pagination, Select } from '../../components/ui';
import { TZ, localInputToIso, zoneLabel } from '../../lib/time';
import { useCategories, useResources } from '../queries';
import { ResourceCard } from './ResourceCard';

export function CataloguePage() {
  const [params, setParams] = useSearchParams();
  const categories = useCategories();

  const q = params.get('q') ?? '';
  const categoryId = params.get('category') ?? '';
  const minCapacity = params.get('capacity') ?? '';
  const date = params.get('date') ?? '';
  const start = params.get('start') ?? '';
  const end = params.get('end') ?? '';
  const page = Number(params.get('page') ?? '1') || 1;

  const availability = date && start && end && end > start
    ? { availableFrom: localInputToIso(`${date}T${start}`), availableTo: localInputToIso(`${date}T${end}`) }
    : {};

  const resources = useResources({
    q: q || undefined,
    categoryId: categoryId || undefined,
    minCapacity: minCapacity ? Number(minCapacity) : undefined,
    page,
    pageSize: 12,
    ...availability,
  });

  const [draft, setDraft] = useState({ q, categoryId, minCapacity, date, start, end });
  const update = (key: keyof typeof draft) => (e: { target: { value: string } }) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));

  function apply(e: FormEvent) {
    e.preventDefault();
    const next = new URLSearchParams();
    if (draft.q.trim()) next.set('q', draft.q.trim());
    if (draft.categoryId) next.set('category', draft.categoryId);
    if (draft.minCapacity) next.set('capacity', draft.minCapacity);
    if (draft.date && draft.start && draft.end) {
      next.set('date', draft.date);
      next.set('start', draft.start);
      next.set('end', draft.end);
    }
    setParams(next);
  }

  function reset() {
    setDraft({ q: '', categoryId: '', minCapacity: '', date: '', start: '', end: '' });
    setParams(new URLSearchParams());
  }

  const timeIncomplete = !!(draft.date || draft.start || draft.end) && !(draft.date && draft.start && draft.end);
  const timeReversed = !!(draft.start && draft.end && draft.end <= draft.start);

  return (
    <>
      <PageHeader eyebrow="Catalogue" title="Find a resource">
        <p className="tabular self-end text-xs text-ink-3">Times in {zoneLabel()}</p>
      </PageHeader>

      <div className="grid gap-8 lg:grid-cols-[18rem_1fr] [&>*]:min-w-0">
        <form onSubmit={apply} aria-label="Search and filters" className="flex h-fit flex-col gap-4 border border-ink bg-card p-5 lg:sticky lg:top-24">
          <Field label="Search">
            {(p) => <Input {...p} type="search" placeholder="Name, description, place…" value={draft.q} onChange={update('q')} />}
          </Field>
          <Field label="Category">
            {(p) => (
              <Select {...p} value={draft.categoryId} onChange={update('categoryId')}>
                <option value="">All categories</option>
                {categories.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Minimum capacity">
            {(p) => <Input {...p} type="number" min={1} inputMode="numeric" value={draft.minCapacity} onChange={update('minCapacity')} />}
          </Field>
          <fieldset className="flex flex-col gap-3 border-t border-dashed border-rule pt-4">
            <legend className="eyebrow mb-1">Free during</legend>
            <Field label="Date">{(p) => <Input {...p} type="date" value={draft.date} onChange={update('date')} />}</Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="From">{(p) => <Input {...p} type="time" step={900} value={draft.start} onChange={update('start')} />}</Field>
              <Field label="To">{(p) => <Input {...p} type="time" step={900} value={draft.end} onChange={update('end')} />}</Field>
            </div>
            {timeIncomplete && <p className="text-xs text-wait">Fill date, start and end to filter by availability.</p>}
            {timeReversed && <p className="text-xs text-signal">End must be after start.</p>}
          </fieldset>
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" disabled={timeReversed}>
              Apply
            </Button>
            <Button variant="ghost" onClick={reset}>
              Reset
            </Button>
          </div>
        </form>

        <section aria-live="polite" aria-busy={resources.isFetching}>
          {resources.isPending ? (
            <LoadingState label="Loading resources…" />
          ) : resources.isError ? (
            <ErrorState error={resources.error} onRetry={() => void resources.refetch()} />
          ) : resources.data.items.length === 0 ? (
            <EmptyState title="No resource matches">Try fewer filters or another time range.</EmptyState>
          ) : (
            <>
              <p className="tabular mb-4 text-sm text-ink-2">
                {resources.data.total} resource{resources.data.total > 1 ? 's' : ''}
                {availability.availableFrom ? ` free on ${date}, ${start}–${end} (${TZ})` : ''}
              </p>
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {resources.data.items.map((r, i) => (
                  <ResourceCard key={r.id} resource={r} index={i} />
                ))}
              </div>
              <Pagination
                page={resources.data.page}
                pageSize={resources.data.pageSize}
                total={resources.data.total}
                onChange={(p) => {
                  const next = new URLSearchParams(params);
                  next.set('page', String(p));
                  setParams(next);
                }}
              />
            </>
          )}
        </section>
      </div>
    </>
  );
}
