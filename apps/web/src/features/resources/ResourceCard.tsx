import { Link } from 'react-router';
import { Tag } from '../../components/ui';
import type { ResourceSummary } from '../../lib/types';

export function ResourceCard({ resource, index = 0 }: { resource: ResourceSummary; index?: number }) {
  return (
    <Link
      to={`/resources/${resource.id}`}
      style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
      className="group flex animate-rise flex-col border border-ink bg-card transition-all hover:-translate-y-0.5 hover:shadow-[5px_5px_0_0_var(--color-ink)] focus-visible:shadow-[5px_5px_0_0_var(--color-ink)]"
    >
      <div className="relative aspect-[16/10] overflow-hidden border-b border-ink bg-paper-2">
        {resource.imageUrl ? (
          <img
            src={resource.imageUrl}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover grayscale-[35%] transition-all duration-300 group-hover:scale-[1.03] group-hover:grayscale-0"
          />
        ) : (
          <div className="hatch flex h-full w-full items-end p-3">
            <span className="bg-paper px-1.5 font-display text-5xl font-bold leading-none text-ink-3" aria-hidden>
              {resource.name.slice(0, 1)}
            </span>
          </div>
        )}
        <span className="eyebrow absolute left-0 top-0 bg-ink px-2 py-1 !text-paper">{resource.category.name}</span>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <h2 className="text-xl font-semibold leading-tight group-hover:text-signal">{resource.name}</h2>
        <p className="text-sm text-ink-2">{resource.location}</p>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
          <Tag>
            <span aria-label="capacity">◉ {resource.capacity}</span>
          </Tag>
          {resource.approvalMode === 'manual' ? <Tag tone="wait">Approval</Tag> : <Tag tone="free">Instant</Tag>}
          {!resource.isActive && <Tag tone="signal">Inactive</Tag>}
        </div>
      </div>
    </Link>
  );
}
