// In-memory repository used by the Supertest suite. It reproduces the
// database constraints that the services rely on: the no-overlap exclusion
// constraint (23P01), unique category names (23505) and restrict foreign keys
// (23503), plus the behavior of the SQL functions in 0004_api_functions.sql.
import { randomUUID } from 'node:crypto';
import { ACTIVE_BOOKING_STATUSES } from '../domain/types.js';
import type {
  AdminStats,
  AppSettings,
  AuditEntry,
  Blackout,
  Booking,
  BookingStatus,
  BookingView,
  Category,
  Notification,
  OpeningWindow,
  Profile,
  Resource,
  ResourceImage,
  ResourceOpeningWindow,
  Theme,
  TimePeriod,
  UserRole,
} from '../domain/types.js';
import { DbError, PG } from '../lib/errors.js';
import type {
  AuditQuery,
  BookingPatch,
  BookingQuery,
  CreateBlackoutResult,
  ManagerSummary,
  NewAuditEntry,
  NewBlackout,
  NewBooking,
  NewNotification,
  NewResource,
  NotificationQuery,
  Page,
  PageQuery,
  ProfileQuery,
  Repository,
  ResourceFilter,
  ResourcePatch,
} from './types.js';

function paginate<T>(items: T[], page: PageQuery): Page<T> {
  const start = (page.page - 1) * page.pageSize;
  return { items: items.slice(start, start + page.pageSize), page: page.page, pageSize: page.pageSize, total: items.length };
}

const overlapsPeriod = (a: TimePeriod, b: TimePeriod) =>
  new Date(a.startTime) < new Date(b.endTime) && new Date(b.startTime) < new Date(a.endTime);

const contains = (haystack: string, needle: string) => haystack.toLowerCase().includes(needle.toLowerCase());

export class MemoryRepository implements Repository {
  profiles = new Map<string, Profile>();
  categories = new Map<string, Category>();
  resources = new Map<string, Resource>();
  images = new Map<string, ResourceImage>();
  openingHours: ResourceOpeningWindow[] = [];
  blackouts = new Map<string, Blackout>();
  managers: { resourceId: string; userId: string }[] = [];
  bookings = new Map<string, Booking>();
  notifications: Notification[] = [];
  audit: AuditEntry[] = [];
  settings: AppSettings = { checkinGraceMinutes: 15, reminderMinutes: 30 };

  constructor(private readonly clock: () => Date = () => new Date()) {}

  private now(): string {
    return this.clock().toISOString();
  }

  // ---------------------------------------------------------------- Profiles
  async getProfile(id: string) {
    return this.profiles.get(id) ?? null;
  }

  async updateProfile(id: string, patch: { displayName?: string; theme?: Theme }) {
    const p = this.profiles.get(id);
    if (!p) return null;
    Object.assign(p, patch);
    return p;
  }

  async listProfiles(query: ProfileQuery) {
    const items = [...this.profiles.values()]
      .filter((p) => !query.search || contains(p.displayName, query.search) || contains(p.email, query.search))
      .filter((p) => !query.role || p.role === query.role)
      .filter((p) => !query.status || p.accountStatus === query.status)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
    return paginate(items, query);
  }

  async setRole(id: string, role: UserRole) {
    const p = this.profiles.get(id);
    if (!p) return null;
    p.role = role;
    return p;
  }

  async suspendUser(id: string, actorId: string, reason: string) {
    const p = this.profiles.get(id);
    if (!p) throw new DbError('P0002', 'profile not found');
    p.accountStatus = 'suspended';
    p.suspensionReason = reason;
    const now = this.now();
    let count = 0;
    for (const b of this.bookings.values()) {
      if (b.userId === id && ACTIVE_BOOKING_STATUSES.includes(b.status) && b.startTime > now) {
        Object.assign(b, {
          status: 'cancelled',
          decidedBy: actorId,
          decidedAt: now,
          decisionReason: `Account suspended: ${reason}`,
          updatedAt: now,
        });
        count += 1;
        await this.createNotifications([
          { recipientId: id, type: 'booking_cancelled', title: 'Booking cancelled', body: 'Account suspended', bookingId: b.id, resourceId: b.resourceId },
        ]);
      }
    }
    await this.addAudit({ actorId, action: 'user.suspended', targetType: 'user', targetId: id, reason });
    return count;
  }

  async reactivateUser(id: string) {
    const p = this.profiles.get(id);
    if (!p) return null;
    p.accountStatus = 'active';
    p.suspensionReason = null;
    return p;
  }

  async listActiveAdminIds() {
    return [...this.profiles.values()].filter((p) => p.role === 'admin' && p.accountStatus === 'active').map((p) => p.id);
  }

  // -------------------------------------------------------------- Categories
  async listCategories() {
    return [...this.categories.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => ({ ...c, resourceCount: [...this.resources.values()].filter((r) => r.categoryId === c.id).length }));
  }

  async getCategory(id: string) {
    return this.categories.get(id) ?? null;
  }

  async createCategory(name: string) {
    if ([...this.categories.values()].some((c) => c.name === name)) {
      throw new DbError(PG.UNIQUE_VIOLATION, 'duplicate key value violates unique constraint');
    }
    const category = { id: randomUUID(), name };
    this.categories.set(category.id, category);
    return category;
  }

  async renameCategory(id: string, name: string) {
    const c = this.categories.get(id);
    if (!c) return null;
    if ([...this.categories.values()].some((o) => o.name === name && o.id !== id)) {
      throw new DbError(PG.UNIQUE_VIOLATION, 'duplicate key value violates unique constraint');
    }
    c.name = name;
    return c;
  }

  async deleteCategory(id: string) {
    if ([...this.resources.values()].some((r) => r.categoryId === id)) {
      throw new DbError(PG.FOREIGN_KEY_VIOLATION, 'violates foreign key constraint');
    }
    return this.categories.delete(id);
  }

  // --------------------------------------------------------------- Resources
  async listResources(filter: ResourceFilter, page: PageQuery | null) {
    const items = [...this.resources.values()]
      .filter((r) => filter.includeInactive || r.isActive)
      .filter((r) => !filter.categoryId || r.categoryId === filter.categoryId)
      .filter((r) => !filter.minCapacity || r.capacity >= filter.minCapacity)
      .filter((r) => !filter.ids || filter.ids.includes(r.id))
      .filter(
        (r) =>
          !filter.search ||
          contains(r.name, filter.search) ||
          contains(r.description, filter.search) ||
          contains(r.location, filter.search),
      )
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    return page ? paginate(items, page) : { items, page: 1, pageSize: items.length, total: items.length };
  }

  async getResource(id: string) {
    return this.resources.get(id) ?? null;
  }

  async createResource(input: NewResource) {
    if (!this.categories.has(input.categoryId)) throw new DbError(PG.FOREIGN_KEY_VIOLATION, 'category');
    const now = this.now();
    const resource: Resource = { ...input, isActive: input.isActive ?? true, id: randomUUID(), createdAt: now, updatedAt: now };
    this.resources.set(resource.id, resource);
    return resource;
  }

  async updateResource(id: string, patch: ResourcePatch) {
    const r = this.resources.get(id);
    if (!r) return null;
    if (patch.categoryId && !this.categories.has(patch.categoryId)) {
      throw new DbError(PG.FOREIGN_KEY_VIOLATION, 'category');
    }
    const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    Object.assign(r, defined, { updatedAt: this.now() });
    if (r.maxDurationMinutes < r.minDurationMinutes) throw new DbError(PG.CHECK_VIOLATION, 'duration');
    return r;
  }

  async listImages(resourceIds: string[]) {
    return [...this.images.values()]
      .filter((i) => resourceIds.includes(i.resourceId))
      .sort((a, b) => a.position - b.position);
  }

  async addImage(resourceId: string, storagePath: string, position: number) {
    const image = { id: randomUUID(), resourceId, storagePath, position };
    this.images.set(image.id, image);
    return image;
  }

  async deleteImage(imageId: string) {
    return this.images.delete(imageId);
  }

  async listOpeningHours(resourceIds: string[]) {
    return this.openingHours
      .filter((w) => resourceIds.includes(w.resourceId))
      .sort((a, b) => a.weekday - b.weekday || a.opensAt.localeCompare(b.opensAt));
  }

  async replaceOpeningHours(resourceId: string, windows: OpeningWindow[]) {
    this.openingHours = [
      ...this.openingHours.filter((w) => w.resourceId !== resourceId),
      ...windows.map((w) => ({ ...w, resourceId })),
    ];
  }

  async listBlackouts(resourceIds: string[], range?: { from?: string; to?: string }) {
    return [...this.blackouts.values()]
      .filter((b) => resourceIds.includes(b.resourceId))
      .filter((b) => !range?.from || b.endTime > range.from)
      .filter((b) => !range?.to || b.startTime < range.to)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }

  async getBlackout(id: string) {
    return this.blackouts.get(id) ?? null;
  }

  async createBlackout(input: NewBlackout, confirm: boolean): Promise<CreateBlackoutResult> {
    const conflicts = [...this.bookings.values()].filter(
      (b) => b.resourceId === input.resourceId && ACTIVE_BOOKING_STATUSES.includes(b.status) && overlapsPeriod(b, input),
    );
    if (conflicts.length > 0 && !confirm) {
      return {
        status: 'conflict',
        conflicts: conflicts.map((c) => ({ id: c.id, startTime: c.startTime, endTime: c.endTime, status: c.status })),
      };
    }
    const blackout: Blackout = { id: randomUUID(), ...input };
    this.blackouts.set(blackout.id, blackout);
    const now = this.now();
    for (const b of conflicts) {
      Object.assign(b, {
        status: 'cancelled',
        decidedBy: input.createdBy,
        decidedAt: now,
        decisionReason: `Resource unavailable: ${input.reason}`,
        updatedAt: now,
      });
      await this.createNotifications([
        { recipientId: b.userId, type: 'booking_cancelled', title: 'Booking cancelled', body: input.reason, bookingId: b.id, resourceId: b.resourceId },
      ]);
      await this.addAudit({ actorId: input.createdBy, action: 'booking.cancelled_by_staff', targetType: 'booking', targetId: b.id, reason: input.reason });
    }
    await this.addAudit({ actorId: input.createdBy, action: 'blackout.created', targetType: 'resource', targetId: input.resourceId, reason: input.reason });
    return { status: 'created', blackout, cancelledCount: conflicts.length };
  }

  async deleteBlackout(id: string) {
    return this.blackouts.delete(id);
  }

  async listManagers(resourceId: string): Promise<ManagerSummary[]> {
    return this.managers
      .filter((m) => m.resourceId === resourceId)
      .map((m) => ({ id: m.userId, displayName: this.profiles.get(m.userId)?.displayName ?? '' }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  async isManager(resourceId: string, userId: string) {
    return this.managers.some((m) => m.resourceId === resourceId && m.userId === userId);
  }

  async managedResourceIds(userId: string) {
    return this.managers.filter((m) => m.userId === userId).map((m) => m.resourceId);
  }

  async addManager(resourceId: string, userId: string) {
    if (!(await this.isManager(resourceId, userId))) this.managers.push({ resourceId, userId });
  }

  async removeManager(resourceId: string, userId: string) {
    const before = this.managers.length;
    this.managers = this.managers.filter((m) => !(m.resourceId === resourceId && m.userId === userId));
    return this.managers.length < before;
  }

  async removeAllAssignments(userId: string) {
    this.managers = this.managers.filter((m) => m.userId !== userId);
  }

  // ---------------------------------------------------------------- Bookings
  async insertBooking(input: NewBooking) {
    if (ACTIVE_BOOKING_STATUSES.includes(input.status)) {
      const clash = [...this.bookings.values()].some(
        (b) => b.resourceId === input.resourceId && ACTIVE_BOOKING_STATUSES.includes(b.status) && overlapsPeriod(b, input),
      );
      if (clash) {
        throw new DbError(PG.EXCLUSION_VIOLATION, 'conflicting key value violates exclusion constraint "bookings_no_overlap"');
      }
    }
    const now = this.now();
    const booking: Booking = {
      id: randomUUID(),
      ...input,
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      checkedInAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.bookings.set(booking.id, booking);
    return { ...booking };
  }

  async getBooking(id: string) {
    const b = this.bookings.get(id);
    return b ? { ...b } : null;
  }

  async listBookings(query: BookingQuery): Promise<Page<BookingView>> {
    const direction = (query.order ?? 'asc') === 'asc' ? 1 : -1;
    const items = [...this.bookings.values()]
      .filter((b) => !query.userId || b.userId === query.userId)
      .filter((b) => !query.resourceIds || query.resourceIds.includes(b.resourceId))
      .filter((b) => !query.statuses?.length || query.statuses.includes(b.status))
      .filter((b) => !query.from || b.endTime > query.from)
      .filter((b) => !query.to || b.startTime < query.to)
      .sort((a, b) => direction * a.startTime.localeCompare(b.startTime))
      .map((b) => ({
        ...b,
        resourceName: this.resources.get(b.resourceId)?.name ?? '',
        ...(query.includeUser ? { userDisplayName: this.profiles.get(b.userId)?.displayName ?? '' } : {}),
      }));
    return paginate(items, query);
  }

  async countActiveBookings(userId: string, now: string) {
    return [...this.bookings.values()].filter(
      (b) => b.userId === userId && ACTIVE_BOOKING_STATUSES.includes(b.status) && b.endTime > now,
    ).length;
  }

  async listBusyPeriods(resourceIds: string[], from: string, to: string) {
    return [...this.bookings.values()]
      .filter(
        (b) =>
          resourceIds.includes(b.resourceId) &&
          ACTIVE_BOOKING_STATUSES.includes(b.status) &&
          b.startTime < to &&
          b.endTime > from,
      )
      .sort((a, b) => a.startTime.localeCompare(b.startTime))
      .map((b) => ({ resourceId: b.resourceId, startTime: b.startTime, endTime: b.endTime }));
  }

  async updateBooking(id: string, expectedStatuses: BookingStatus[], patch: BookingPatch) {
    const b = this.bookings.get(id);
    if (!b || !expectedStatuses.includes(b.status)) return null;
    const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    Object.assign(b, defined, { updatedAt: this.now() });
    return { ...b };
  }

  // ----------------------------------------------------------- Notifications
  async createNotifications(rows: NewNotification[]) {
    for (const r of rows) {
      this.notifications.push({
        id: randomUUID(),
        recipientId: r.recipientId,
        type: r.type,
        title: r.title,
        body: r.body,
        bookingId: r.bookingId ?? null,
        resourceId: r.resourceId ?? null,
        readAt: null,
        createdAt: this.now(),
      });
    }
  }

  async listNotifications(userId: string, query: NotificationQuery) {
    const mine = this.notifications.filter((n) => n.recipientId === userId);
    const items = mine.filter((n) => !query.unreadOnly || !n.readAt).slice().reverse();
    return { ...paginate(items, query), unread: mine.filter((n) => !n.readAt).length };
  }

  async markNotificationRead(id: string, userId: string, readAt: string) {
    const n = this.notifications.find((x) => x.id === id && x.recipientId === userId);
    if (!n) return null;
    n.readAt ??= readAt;
    return n;
  }

  async markAllNotificationsRead(userId: string, readAt: string) {
    let count = 0;
    for (const n of this.notifications) {
      if (n.recipientId === userId && !n.readAt) {
        n.readAt = readAt;
        count += 1;
      }
    }
    return count;
  }

  // ------------------------------------------------------------------- Audit
  async addAudit(entry: NewAuditEntry) {
    this.audit.push({ id: randomUUID(), ...entry, reason: entry.reason ?? null, createdAt: this.now() });
  }

  async listAudit(query: AuditQuery) {
    const items = this.audit
      .filter((a) => !query.action || a.action === query.action)
      .filter((a) => !query.actorId || a.actorId === query.actorId)
      .filter((a) => !query.targetType || a.targetType === query.targetType)
      .filter((a) => !query.targetId || a.targetId === query.targetId)
      .filter((a) => !query.from || a.createdAt >= query.from)
      .filter((a) => !query.to || a.createdAt < query.to)
      .slice()
      .reverse()
      .map((a) => ({ ...a, actorName: a.actorId ? (this.profiles.get(a.actorId)?.displayName ?? null) : null }));
    return paginate(items, query);
  }

  // ------------------------------------------------------- Stats and settings
  async stats(from: string, to: string): Promise<AdminStats> {
    const period = [...this.bookings.values()].filter((b) => b.startTime >= from && b.startTime < to);
    const byStatus: Partial<Record<BookingStatus, number>> = {};
    for (const b of period) byStatus[b.status] = (byStatus[b.status] ?? 0) + 1;
    const noShow = byStatus.no_show ?? 0;
    const finished = noShow + (byStatus.completed ?? 0);
    const counts = new Map<string, number>();
    for (const b of period) {
      if (b.status === 'cancelled' || b.status === 'rejected') continue;
      counts.set(b.resourceId, (counts.get(b.resourceId) ?? 0) + 1);
    }
    const topResources = [...counts.entries()]
      .map(([resourceId, bookings]) => ({ resourceId, name: this.resources.get(resourceId)?.name ?? '', bookings }))
      .sort((a, b) => b.bookings - a.bookings || a.name.localeCompare(b.name))
      .slice(0, 5);
    return {
      users: this.profiles.size,
      activeResources: [...this.resources.values()].filter((r) => r.isActive).length,
      bookingsByStatus: byStatus,
      noShowRate: finished === 0 ? 0 : Math.round((noShow / finished) * 10_000) / 10_000,
      topResources,
    };
  }

  async getSettings() {
    return this.settings;
  }

  // ------------------------------------------------------------ Test helpers
  seedProfile(partial: Partial<Profile> & { id?: string } = {}): Profile {
    const profile: Profile = {
      id: partial.id ?? randomUUID(),
      displayName: partial.displayName ?? 'Test User',
      email: partial.email ?? `${randomUUID().slice(0, 8)}@example.edu`,
      role: partial.role ?? 'member',
      accountStatus: partial.accountStatus ?? 'active',
      suspensionReason: partial.suspensionReason ?? null,
      theme: partial.theme ?? 'system',
      createdAt: partial.createdAt ?? this.now(),
    };
    this.profiles.set(profile.id, profile);
    return profile;
  }
}
