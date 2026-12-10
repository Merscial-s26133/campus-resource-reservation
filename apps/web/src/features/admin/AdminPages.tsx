// Administration (section 6.4): statistics, users, resources & categories,
// audit log.
import { useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { useToast } from '../../components/Toaster';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  PageHeader,
  Pagination,
  Select,
  Tag,
  Textarea,
  cx,
  statusLabel,
} from '../../components/ui';
import { errorMessage } from '../../lib/apiClient';
import { dayBounds, fmtDate, fmtDateTime, todayLocal, addDaysToDate } from '../../lib/time';
import type { BookingStatus, UserRole, UserSummary } from '../../lib/types';
import { useAuth } from '../auth/AuthProvider';
import { ResourceForm } from '../manager/ResourceForm';
import { useAuditLog, useCategories, useCategoryMutations, useCreateResource, useResources, useStats, useUserMutations, useUsers } from '../queries';

export function AdminLayout() {
  const links = [
    ['/admin', 'Overview'],
    ['/admin/users', 'Users'],
    ['/admin/resources', 'Resources'],
    ['/admin/audit', 'Audit log'],
  ] as const;
  return (
    <>
      <PageHeader eyebrow="Administration" title="Control room" />
      <nav aria-label="Administration" className="mb-8 flex flex-wrap gap-2">
        {links.map(([to, label]) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              cx('border px-3 py-1.5 text-sm font-bold', isActive ? 'border-ink bg-ink text-paper' : 'border-rule bg-card hover:border-ink')
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </>
  );
}

// ------------------------------------------------------------------ Overview
function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: 'signal' }) {
  return (
    <div className="border border-ink bg-card p-4">
      <p className="eyebrow">{label}</p>
      <p className={cx('tabular mt-1 text-4xl font-bold', tone === 'signal' && 'text-signal')}>{value}</p>
    </div>
  );
}

const STATUS_ORDER: BookingStatus[] = ['confirmed', 'completed', 'pending', 'cancelled', 'rejected', 'expired', 'no_show'];

export function AdminOverview() {
  const today = todayLocal();
  const [range, setRange] = useState({ from: addDaysToDate(today, -30), to: today });
  const stats = useStats(dayBounds(range.from).from, dayBounds(range.to).to);

  return (
    <div className="flex flex-col gap-8">
      <form className="flex flex-wrap items-end gap-3" aria-label="Period" onSubmit={(e) => e.preventDefault()}>
        <Field label="From">{(p) => <Input {...p} type="date" value={range.from} max={range.to} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />}</Field>
        <Field label="To">{(p) => <Input {...p} type="date" value={range.to} min={range.from} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />}</Field>
      </form>
      {stats.isPending ? (
        <LoadingState />
      ) : stats.isError ? (
        <ErrorState error={stats.error} onRetry={() => void stats.refetch()} />
      ) : (
        (() => {
          const s = stats.data;
          const total = Object.values(s.bookingsByStatus).reduce((a, b) => a + (b ?? 0), 0);
          const maxTop = Math.max(1, ...s.topResources.map((t) => t.bookings));
          return (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Users" value={s.users} />
                <Stat label="Active resources" value={s.activeResources} />
                <Stat label="Bookings in period" value={total} />
                <Stat label="No-show rate" value={`${Math.round(s.noShowRate * 100)}%`} tone={s.noShowRate > 0.15 ? 'signal' : undefined} />
              </div>
              <div className="grid gap-8 lg:grid-cols-2">
                <section className="border border-ink bg-card p-5">
                  <h2 className="mb-4 text-xl">Bookings by status</h2>
                  <ul className="flex flex-col gap-2">
                    {STATUS_ORDER.map((st) => {
                      const n = s.bookingsByStatus[st] ?? 0;
                      return (
                        <li key={st} className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-3 text-sm">
                          <span className="font-bold">{statusLabel[st]}</span>
                          <span className="h-4 bg-paper-2" aria-hidden>
                            <span className={cx('block h-full', st === 'no_show' || st === 'rejected' ? 'bg-signal' : 'bg-ink')} style={{ width: `${total ? (n / total) * 100 : 0}%` }} />
                          </span>
                          <span className="tabular text-right">{n}</span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
                <section className="border border-ink bg-card p-5">
                  <h2 className="mb-4 text-xl">Most booked resources</h2>
                  {s.topResources.length === 0 ? (
                    <p className="text-sm text-ink-2">No booking in this period.</p>
                  ) : (
                    <ol className="flex flex-col gap-2">
                      {s.topResources.map((t) => (
                        <li key={t.resourceId} className="grid grid-cols-[1fr_8rem_2.5rem] items-center gap-3 text-sm">
                          <Link to={`/resources/${t.resourceId}`} className="truncate font-bold hover:text-signal">
                            {t.name}
                          </Link>
                          <span className="h-4 bg-paper-2" aria-hidden>
                            <span className="hatch block h-full border border-ink" style={{ width: `${(t.bookings / maxTop) * 100}%` }} />
                          </span>
                          <span className="tabular text-right">{t.bookings}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </div>
            </>
          );
        })()
      )}
    </div>
  );
}

// --------------------------------------------------------------------- Users
export function AdminUsers() {
  const { me } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [role, setRole] = useState<UserRole | ''>('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const users = useUsers({ q: q || undefined, role: role || undefined, status: status || undefined, page });
  const { role: changeRole, suspend, reactivate } = useUserMutations();
  const [suspending, setSuspending] = useState<UserSummary | null>(null);
  const [reason, setReason] = useState('');

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem_10rem]">
        <Field label="Search">{(p) => <Input {...p} type="search" value={q} placeholder="Name or email" onChange={(e) => { setQ(e.target.value); setPage(1); }} />}</Field>
        <Field label="Role">
          {(p) => (
            <Select {...p} value={role} onChange={(e) => { setRole(e.target.value as UserRole | ''); setPage(1); }}>
              <option value="">All</option>
              <option value="member">Member</option>
              <option value="manager">Manager</option>
              <option value="admin">Admin</option>
            </Select>
          )}
        </Field>
        <Field label="Status">
          {(p) => (
            <Select {...p} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="">All</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </Select>
          )}
        </Field>
      </div>

      {users.isPending ? (
        <LoadingState />
      ) : users.isError ? (
        <ErrorState error={users.error} onRetry={() => void users.refetch()} />
      ) : users.data.items.length === 0 ? (
        <EmptyState title="No user found" />
      ) : (
        <div className="overflow-x-auto border border-ink bg-card">
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="border-b border-ink bg-paper-2 text-left">
              <tr>
                <th scope="col" className="px-4 py-2">User</th>
                <th scope="col" className="px-4 py-2">Role</th>
                <th scope="col" className="px-4 py-2">Status</th>
                <th scope="col" className="px-4 py-2">Joined</th>
                <th scope="col" className="px-4 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {users.data.items.map((u) => {
                const self = u.id === me?.id;
                return (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5">
                      <span className="block font-bold">{u.displayName}{self && ' (you)'}</span>
                      <span className="text-xs text-ink-3">{u.email}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <Select
                        aria-label={`Role of ${u.displayName}`}
                        value={u.role}
                        disabled={self || changeRole.isPending}
                        className="w-32 py-1"
                        onChange={(e) =>
                          changeRole.mutateAsync({ id: u.id, role: e.target.value as UserRole }).then(
                            () => toast({ tone: 'success', title: 'Role updated', body: u.displayName }),
                            (err) => toast({ tone: 'error', title: 'Role change failed', body: errorMessage(err) }),
                          )
                        }
                      >
                        <option value="member">Member</option>
                        <option value="manager">Manager</option>
                        <option value="admin">Admin</option>
                      </Select>
                    </td>
                    <td className="px-4 py-2.5">
                      {u.accountStatus === 'suspended' ? (
                        <span title={u.suspensionReason ?? undefined}><Tag tone="signal">Suspended</Tag></span>
                      ) : (
                        <Tag tone="free">Active</Tag>
                      )}
                    </td>
                    <td className="tabular px-4 py-2.5">{fmtDate(u.createdAt)}</td>
                    <td className="px-4 py-2.5 text-right">
                      {!self &&
                        (u.accountStatus === 'active' ? (
                          <Button size="sm" variant="danger" onClick={() => { setSuspending(u); setReason(''); }}>
                            Suspend
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            busy={reactivate.isPending && reactivate.variables === u.id}
                            onClick={() =>
                              reactivate.mutateAsync(u.id).then(
                                () => toast({ tone: 'success', title: 'Account reactivated', body: u.displayName }),
                                (err) => toast({ tone: 'error', title: 'Failed', body: errorMessage(err) }),
                              )
                            }
                          >
                            Reactivate
                          </Button>
                        ))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {users.data && <Pagination page={page} pageSize={users.data.pageSize} total={users.data.total} onChange={setPage} />}

      <ConfirmDialog
        open={!!suspending}
        title={`Suspend ${suspending?.displayName ?? ''}?`}
        confirmLabel="Suspend"
        busy={suspend.isPending}
        onCancel={() => setSuspending(null)}
        onConfirm={async () => {
          if (!suspending || reason.trim().length < 3) return;
          try {
            const res = await suspend.mutateAsync({ id: suspending.id, reason: reason.trim() });
            toast({ tone: 'success', title: 'Account suspended', body: `${res.cancelledBookings} future booking(s) cancelled.` });
            setSuspending(null);
          } catch (e) {
            toast({ tone: 'error', title: 'Suspension failed', body: errorMessage(e) });
          }
        }}
      >
        <p>The user can still sign in but cannot book. All their future bookings are cancelled.</p>
        <Field label="Reason" error={reason && reason.trim().length < 3 ? 'At least 3 characters' : undefined}>
          {(p) => <Textarea {...p} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />}
        </Field>
      </ConfirmDialog>
    </div>
  );
}

// ---------------------------------------------------- Resources & categories
function Categories() {
  const categories = useCategories();
  const { create, rename, remove } = useCategoryMutations();
  const toast = useToast();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);

  const fail = (e: unknown) => toast({ tone: 'error', title: 'Category update failed', body: errorMessage(e) });

  return (
    <section className="border border-ink bg-card p-5">
      <h2 className="mb-4 text-xl">Categories</h2>
      <form
        className="mb-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length < 2) return;
          create.mutateAsync(name.trim()).then(() => setName(''), fail);
        }}
      >
        <Input aria-label="New category name" value={name} onChange={(e) => setName(e.target.value)} placeholder="New category" />
        <Button type="submit" size="sm" busy={create.isPending}>Add</Button>
      </form>
      <ul className="divide-y divide-rule">
        {categories.data?.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 py-2">
            {editing?.id === c.id ? (
              <form
                className="flex flex-1 gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  rename.mutateAsync({ id: c.id, name: editing.name.trim() }).then(() => setEditing(null), fail);
                }}
              >
                <Input aria-label="Category name" value={editing.name} onChange={(e) => setEditing({ id: c.id, name: e.target.value })} className="py-1" />
                <Button type="submit" size="sm">Save</Button>
              </form>
            ) : (
              <>
                <span>
                  <span className="font-bold">{c.name}</span>
                  {c.resourceCount !== undefined && <span className="tabular ml-2 text-xs text-ink-3">{c.resourceCount}</span>}
                </span>
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing({ id: c.id, name: c.name })}>Rename</Button>
                  <Button size="sm" variant="ghost" onClick={() => remove.mutateAsync(c.id).catch(fail)}>Delete</Button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-ink-3">A category that still has resources cannot be deleted.</p>
    </section>
  );
}

export function AdminResources() {
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const resources = useResources({ includeInactive: true, page, pageSize: 20 });
  const create = useCreateResource();
  const navigate = useNavigate();

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_20rem] [&>*]:min-w-0">
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl">Resources</h2>
          <Button size="sm" onClick={() => setCreating((v) => !v)} aria-expanded={creating}>
            {creating ? 'Close' : '+ New resource'}
          </Button>
        </div>
        {creating && (
          <div className="border-2 border-ink bg-card p-5">
            <ResourceForm
              submitLabel="Create resource"
              onSubmit={async (v) => {
                const r = await create.mutateAsync(v);
                navigate(`/manage/resources/${r.id}`);
              }}
            />
          </div>
        )}
        {resources.isPending ? (
          <LoadingState />
        ) : resources.isError ? (
          <ErrorState error={resources.error} onRetry={() => void resources.refetch()} />
        ) : resources.data.items.length === 0 ? (
          <EmptyState title="No resource yet" />
        ) : (
          <ul className="divide-y divide-rule border border-ink bg-card">
            {resources.data.items.map((r) => (
              <li key={r.id}>
                <Link to={`/manage/resources/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-paper-2">
                  <span>
                    <span className="block font-bold">{r.name}</span>
                    <span className="text-xs text-ink-3">{r.category.name} · {r.location}</span>
                  </span>
                  {r.isActive ? <Tag tone="free">Active</Tag> : <Tag tone="signal">Inactive</Tag>}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {resources.data && <Pagination page={page} pageSize={resources.data.pageSize} total={resources.data.total} onChange={setPage} />}
      </section>
      <Categories />
    </div>
  );
}

// ----------------------------------------------------------------- Audit log
const AUDIT_ACTIONS = [
  'user.role_changed',
  'user.suspended',
  'user.reactivated',
  'resource.created',
  'resource.updated',
  'resource.deactivated',
  'resource.reactivated',
  'manager.assigned',
  'manager.removed',
  'booking.approved',
  'booking.rejected',
  'booking.cancelled_by_staff',
  'blackout.created',
  'blackout.deleted',
  'category.created',
  'category.renamed',
  'category.deleted',
];

export function AdminAudit() {
  const [action, setAction] = useState('');
  const [targetType, setTargetType] = useState('');
  const [page, setPage] = useState(1);
  const log = useAuditLog({ action: action || undefined, targetType: targetType || undefined, page });

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Action">
          {(p) => (
            <Select {...p} value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
              <option value="">All</option>
              {AUDIT_ACTIONS.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Target type">
          {(p) => (
            <Select {...p} value={targetType} onChange={(e) => { setTargetType(e.target.value); setPage(1); }}>
              <option value="">All</option>
              <option value="booking">Booking</option>
              <option value="resource">Resource</option>
              <option value="user">User</option>
              <option value="category">Category</option>
              <option value="blackout">Blackout</option>
            </Select>
          )}
        </Field>
      </div>
      {log.isPending ? (
        <LoadingState />
      ) : log.isError ? (
        <ErrorState error={log.error} onRetry={() => void log.refetch()} />
      ) : log.data.items.length === 0 ? (
        <EmptyState title="No entry" />
      ) : (
        <ol className="flex flex-col border-l-2 border-ink pl-5">
          {log.data.items.map((e) => (
            <li key={e.id} className="relative py-2.5 before:absolute before:-left-[1.62rem] before:top-4 before:h-2.5 before:w-2.5 before:bg-ink">
              <p className="tabular text-xs text-ink-3">{fmtDateTime(e.createdAt)}</p>
              <p>
                <strong>{e.actorName ?? 'System'}</strong> <code className="tabular bg-paper-2 px-1 text-sm">{e.action}</code>{' '}
                <span className="text-sm text-ink-2">
                  {e.targetType}
                  {e.targetId ? ` ${e.targetId.slice(0, 8)}` : ''}
                </span>
              </p>
              {e.reason && <p className="text-sm text-ink-2">“{e.reason}”</p>}
            </li>
          ))}
        </ol>
      )}
      {log.data && <Pagination page={page} pageSize={log.data.pageSize} total={log.data.total} onChange={setPage} />}
    </div>
  );
}
