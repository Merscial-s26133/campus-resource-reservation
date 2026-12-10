// Production repository backed by Supabase (PostgREST + RPC functions).
// Uses the service role client: authorization is enforced by the services.
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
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
import { DbError } from '../lib/errors.js';
import {
  type AuditRow,
  type BlackoutRow,
  type BookingRow,
  type ImageRow,
  type NotificationRow,
  type OpeningRow,
  type ProfileRow,
  type ResourceRow,
  fromBookingPatch,
  fromResourcePatch,
  iso,
  sanitizeSearch,
  toAudit,
  toBlackout,
  toBooking,
  toBookingView,
  toCategory,
  toImage,
  toNotification,
  toOpening,
  toProfile,
  toResource,
} from './mappers.js';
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

function fail(error: PostgrestError): never {
  throw new DbError(error.code ?? 'UNKNOWN', error.message);
}

function check<T>(result: { data: T | null; error: PostgrestError | null }): T | null {
  if (result.error) fail(result.error);
  return result.data;
}

function rangeOf(page: PageQuery): [number, number] {
  const from = (page.page - 1) * page.pageSize;
  return [from, from + page.pageSize - 1];
}

const BOOKING_SELECT = '*, resources(name)';
const BOOKING_SELECT_WITH_USER = '*, resources(name), profiles!bookings_user_id_fkey(display_name)';

export class SupabaseRepository implements Repository {
  constructor(private readonly db: SupabaseClient) {}

  // -------------------------------------------------------------------------
  // Profiles
  // -------------------------------------------------------------------------
  async getProfile(id: string): Promise<Profile | null> {
    const data = check(await this.db.from('profiles').select('*').eq('id', id).maybeSingle());
    return data ? toProfile(data as ProfileRow) : null;
  }

  async updateProfile(id: string, patch: { displayName?: string; theme?: Theme }): Promise<Profile | null> {
    const row: Record<string, unknown> = {};
    if (patch.displayName !== undefined) row.display_name = patch.displayName;
    if (patch.theme !== undefined) row.theme = patch.theme;
    const data = check(await this.db.from('profiles').update(row).eq('id', id).select('*').maybeSingle());
    return data ? toProfile(data as ProfileRow) : null;
  }

  async listProfiles(query: ProfileQuery): Promise<Page<Profile>> {
    let q = this.db.from('profiles').select('*', { count: 'exact' });
    const term = query.search ? sanitizeSearch(query.search) : '';
    if (term) q = q.or(`display_name.ilike.*${term}*,email.ilike.*${term}*`);
    if (query.role) q = q.eq('role', query.role);
    if (query.status) q = q.eq('account_status', query.status);
    const [from, to] = rangeOf(query);
    const { data, error, count } = await q.order('display_name').range(from, to);
    if (error) fail(error);
    return {
      items: (data as ProfileRow[]).map(toProfile),
      page: query.page,
      pageSize: query.pageSize,
      total: count ?? 0,
    };
  }

  async setRole(id: string, role: UserRole): Promise<Profile | null> {
    const data = check(await this.db.from('profiles').update({ role }).eq('id', id).select('*').maybeSingle());
    return data ? toProfile(data as ProfileRow) : null;
  }

  async suspendUser(id: string, actorId: string, reason: string): Promise<number> {
    const data = check(
      await this.db.rpc('suspend_user', { p_user: id, p_actor: actorId, p_reason: reason }),
    );
    return Number(data ?? 0);
  }

  async reactivateUser(id: string): Promise<Profile | null> {
    const data = check(
      await this.db
        .from('profiles')
        .update({ account_status: 'active', suspension_reason: null })
        .eq('id', id)
        .select('*')
        .maybeSingle(),
    );
    return data ? toProfile(data as ProfileRow) : null;
  }

  async listActiveAdminIds(): Promise<string[]> {
    const data = check(
      await this.db.from('profiles').select('id').eq('role', 'admin').eq('account_status', 'active'),
    );
    return ((data ?? []) as { id: string }[]).map((r) => r.id);
  }

  // -------------------------------------------------------------------------
  // Categories
  // -------------------------------------------------------------------------
  async listCategories(): Promise<(Category & { resourceCount: number })[]> {
    const data = check(await this.db.from('categories').select('id, name, resources(count)').order('name'));
    return ((data ?? []) as { id: string; name: string; resources: { count: number }[] }[]).map((r) => ({
      ...toCategory(r),
      resourceCount: r.resources?.[0]?.count ?? 0,
    }));
  }

  async getCategory(id: string): Promise<Category | null> {
    const data = check(await this.db.from('categories').select('id, name').eq('id', id).maybeSingle());
    return data ? toCategory(data as Category) : null;
  }

  async createCategory(name: string): Promise<Category> {
    const data = check(await this.db.from('categories').insert({ name }).select('id, name').single());
    return toCategory(data as unknown as Category);
  }

  async renameCategory(id: string, name: string): Promise<Category | null> {
    const data = check(
      await this.db.from('categories').update({ name }).eq('id', id).select('id, name').maybeSingle(),
    );
    return data ? toCategory(data as Category) : null;
  }

  async deleteCategory(id: string): Promise<boolean> {
    const data = check(await this.db.from('categories').delete().eq('id', id).select('id'));
    return ((data ?? []) as unknown[]).length > 0;
  }

  // -------------------------------------------------------------------------
  // Resources
  // -------------------------------------------------------------------------
  async listResources(filter: ResourceFilter, page: PageQuery | null): Promise<Page<Resource>> {
    let q = this.db.from('resources').select('*', { count: 'exact' });
    if (!filter.includeInactive) q = q.eq('is_active', true);
    if (filter.categoryId) q = q.eq('category_id', filter.categoryId);
    if (filter.minCapacity) q = q.gte('capacity', filter.minCapacity);
    if (filter.ids) q = q.in('id', filter.ids.length ? filter.ids : ['00000000-0000-0000-0000-000000000000']);
    const term = filter.search ? sanitizeSearch(filter.search) : '';
    if (term) q = q.or(`name.ilike.*${term}*,description.ilike.*${term}*,location.ilike.*${term}*`);
    q = q.order('name').order('id');
    if (page) {
      const [from, to] = rangeOf(page);
      q = q.range(from, to);
    } else {
      q = q.limit(1000);
    }
    const { data, error, count } = await q;
    if (error) fail(error);
    const items = (data as ResourceRow[]).map(toResource);
    return {
      items,
      page: page?.page ?? 1,
      pageSize: page?.pageSize ?? items.length,
      total: count ?? items.length,
    };
  }

  async getResource(id: string): Promise<Resource | null> {
    const data = check(await this.db.from('resources').select('*').eq('id', id).maybeSingle());
    return data ? toResource(data as ResourceRow) : null;
  }

  async createResource(input: NewResource): Promise<Resource> {
    const data = check(
      await this.db.from('resources').insert(fromResourcePatch(input)).select('*').single(),
    );
    return toResource(data as unknown as ResourceRow);
  }

  async updateResource(id: string, patch: ResourcePatch): Promise<Resource | null> {
    const row = fromResourcePatch(patch);
    if (Object.keys(row).length === 0) return this.getResource(id);
    const data = check(await this.db.from('resources').update(row).eq('id', id).select('*').maybeSingle());
    return data ? toResource(data as ResourceRow) : null;
  }

  async listImages(resourceIds: string[]): Promise<ResourceImage[]> {
    if (resourceIds.length === 0) return [];
    const data = check(
      await this.db.from('resource_images').select('*').in('resource_id', resourceIds).order('position'),
    );
    return ((data ?? []) as ImageRow[]).map(toImage);
  }

  async addImage(resourceId: string, storagePath: string, position: number): Promise<ResourceImage> {
    const data = check(
      await this.db
        .from('resource_images')
        .insert({ resource_id: resourceId, storage_path: storagePath, position })
        .select('*')
        .single(),
    );
    return toImage(data as unknown as ImageRow);
  }

  async deleteImage(imageId: string): Promise<boolean> {
    const data = check(await this.db.from('resource_images').delete().eq('id', imageId).select('id'));
    return ((data ?? []) as unknown[]).length > 0;
  }

  async listOpeningHours(resourceIds: string[]): Promise<ResourceOpeningWindow[]> {
    if (resourceIds.length === 0) return [];
    const data = check(
      await this.db
        .from('opening_hours')
        .select('resource_id, weekday, opens_at, closes_at')
        .in('resource_id', resourceIds)
        .order('weekday')
        .order('opens_at'),
    );
    return ((data ?? []) as OpeningRow[]).map(toOpening);
  }

  async replaceOpeningHours(resourceId: string, windows: OpeningWindow[]): Promise<void> {
    check(await this.db.rpc('replace_opening_hours', { p_resource: resourceId, p_windows: windows }));
  }

  async listBlackouts(resourceIds: string[], range?: { from?: string; to?: string }): Promise<Blackout[]> {
    if (resourceIds.length === 0) return [];
    let q = this.db.from('blackouts').select('*').in('resource_id', resourceIds);
    if (range?.from) q = q.gt('end_time', range.from);
    if (range?.to) q = q.lt('start_time', range.to);
    const data = check(await q.order('start_time'));
    return ((data ?? []) as BlackoutRow[]).map(toBlackout);
  }

  async getBlackout(id: string): Promise<Blackout | null> {
    const data = check(await this.db.from('blackouts').select('*').eq('id', id).maybeSingle());
    return data ? toBlackout(data as BlackoutRow) : null;
  }

  async createBlackout(input: NewBlackout, confirm: boolean): Promise<CreateBlackoutResult> {
    const data = check(
      await this.db.rpc('create_blackout', {
        p_resource: input.resourceId,
        p_start: input.startTime,
        p_end: input.endTime,
        p_reason: input.reason,
        p_actor: input.createdBy,
        p_confirm: confirm,
      }),
    ) as
      | { status: 'conflict'; conflicts: { id: string; startTime: string; endTime: string; status: BookingStatus }[] }
      | {
          status: 'created';
          cancelledCount: number;
          blackout: { id: string; resourceId: string; startTime: string; endTime: string; reason: string };
        };
    if (data.status === 'conflict') {
      return {
        status: 'conflict',
        conflicts: data.conflicts.map((c) => ({ ...c, startTime: iso(c.startTime), endTime: iso(c.endTime) })),
      };
    }
    return {
      status: 'created',
      cancelledCount: data.cancelledCount,
      blackout: {
        ...data.blackout,
        startTime: iso(data.blackout.startTime),
        endTime: iso(data.blackout.endTime),
        createdBy: input.createdBy,
      },
    };
  }

  async deleteBlackout(id: string): Promise<boolean> {
    const data = check(await this.db.from('blackouts').delete().eq('id', id).select('id'));
    return ((data ?? []) as unknown[]).length > 0;
  }

  async listManagers(resourceId: string): Promise<ManagerSummary[]> {
    const data = check(
      await this.db
        .from('resource_managers')
        .select('user_id, profiles(display_name)')
        .eq('resource_id', resourceId),
    );
    return ((data ?? []) as unknown as { user_id: string; profiles: { display_name: string } | null }[])
      .map((r) => ({ id: r.user_id, displayName: r.profiles?.display_name ?? '' }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  async isManager(resourceId: string, userId: string): Promise<boolean> {
    const { count, error } = await this.db
      .from('resource_managers')
      .select('user_id', { count: 'exact', head: true })
      .eq('resource_id', resourceId)
      .eq('user_id', userId);
    if (error) fail(error);
    return (count ?? 0) > 0;
  }

  async managedResourceIds(userId: string): Promise<string[]> {
    const data = check(await this.db.from('resource_managers').select('resource_id').eq('user_id', userId));
    return ((data ?? []) as { resource_id: string }[]).map((r) => r.resource_id);
  }

  async addManager(resourceId: string, userId: string): Promise<void> {
    check(
      await this.db
        .from('resource_managers')
        .upsert({ resource_id: resourceId, user_id: userId }, { onConflict: 'resource_id,user_id', ignoreDuplicates: true }),
    );
  }

  async removeManager(resourceId: string, userId: string): Promise<boolean> {
    const data = check(
      await this.db
        .from('resource_managers')
        .delete()
        .eq('resource_id', resourceId)
        .eq('user_id', userId)
        .select('user_id'),
    );
    return ((data ?? []) as unknown[]).length > 0;
  }

  async removeAllAssignments(userId: string): Promise<void> {
    check(await this.db.from('resource_managers').delete().eq('user_id', userId));
  }

  // -------------------------------------------------------------------------
  // Bookings
  // -------------------------------------------------------------------------
  async insertBooking(input: NewBooking): Promise<Booking> {
    const data = check(
      await this.db
        .from('bookings')
        .insert({
          resource_id: input.resourceId,
          user_id: input.userId,
          start_time: input.startTime,
          end_time: input.endTime,
          purpose: input.purpose,
          attendees: input.attendees,
          status: input.status,
        })
        .select('*')
        .single(),
    );
    return toBooking(data as unknown as BookingRow);
  }

  async getBooking(id: string): Promise<Booking | null> {
    const data = check(await this.db.from('bookings').select('*').eq('id', id).maybeSingle());
    return data ? toBooking(data as BookingRow) : null;
  }

  async listBookings(query: BookingQuery): Promise<Page<BookingView>> {
    let q = this.db
      .from('bookings')
      .select(query.includeUser ? BOOKING_SELECT_WITH_USER : BOOKING_SELECT, { count: 'exact' });
    if (query.userId) q = q.eq('user_id', query.userId);
    if (query.resourceIds) {
      q = q.in('resource_id', query.resourceIds.length ? query.resourceIds : ['00000000-0000-0000-0000-000000000000']);
    }
    if (query.statuses?.length) q = q.in('status', query.statuses);
    if (query.from) q = q.gt('end_time', query.from);
    if (query.to) q = q.lt('start_time', query.to);
    const [from, to] = rangeOf(query);
    const { data, error, count } = await q
      .order('start_time', { ascending: (query.order ?? 'asc') === 'asc' })
      .order('id')
      .range(from, to);
    if (error) fail(error);
    return {
      items: ((data ?? []) as unknown as BookingRow[]).map(toBookingView),
      page: query.page,
      pageSize: query.pageSize,
      total: count ?? 0,
    };
  }

  async countActiveBookings(userId: string, now: string): Promise<number> {
    const { count, error } = await this.db
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .in('status', [...ACTIVE_BOOKING_STATUSES])
      .gt('end_time', now);
    if (error) fail(error);
    return count ?? 0;
  }

  async listBusyPeriods(
    resourceIds: string[],
    from: string,
    to: string,
  ): Promise<(TimePeriod & { resourceId: string })[]> {
    if (resourceIds.length === 0) return [];
    const data = check(
      await this.db
        .from('bookings')
        .select('resource_id, start_time, end_time')
        .in('resource_id', resourceIds)
        .in('status', [...ACTIVE_BOOKING_STATUSES])
        .lt('start_time', to)
        .gt('end_time', from)
        .order('start_time'),
    );
    return ((data ?? []) as { resource_id: string; start_time: string; end_time: string }[]).map((r) => ({
      resourceId: r.resource_id,
      startTime: iso(r.start_time),
      endTime: iso(r.end_time),
    }));
  }

  async updateBooking(id: string, expectedStatuses: BookingStatus[], patch: BookingPatch): Promise<Booking | null> {
    const data = check(
      await this.db
        .from('bookings')
        .update(fromBookingPatch(patch))
        .eq('id', id)
        .in('status', expectedStatuses)
        .select('*')
        .maybeSingle(),
    );
    return data ? toBooking(data as BookingRow) : null;
  }

  // -------------------------------------------------------------------------
  // Notifications
  // -------------------------------------------------------------------------
  async createNotifications(rows: NewNotification[]): Promise<void> {
    if (rows.length === 0) return;
    check(
      await this.db.from('notifications').insert(
        rows.map((r) => ({
          recipient_id: r.recipientId,
          type: r.type,
          title: r.title,
          body: r.body,
          booking_id: r.bookingId ?? null,
          resource_id: r.resourceId ?? null,
        })),
      ),
    );
  }

  async listNotifications(
    userId: string,
    query: NotificationQuery,
  ): Promise<Page<Notification> & { unread: number }> {
    let q = this.db.from('notifications').select('*', { count: 'exact' }).eq('recipient_id', userId);
    if (query.unreadOnly) q = q.is('read_at', null);
    const [from, to] = rangeOf(query);
    const { data, error, count } = await q.order('created_at', { ascending: false }).range(from, to);
    if (error) fail(error);
    const unreadResult = await this.db
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('recipient_id', userId)
      .is('read_at', null);
    if (unreadResult.error) fail(unreadResult.error);
    return {
      items: ((data ?? []) as NotificationRow[]).map(toNotification),
      page: query.page,
      pageSize: query.pageSize,
      total: count ?? 0,
      unread: unreadResult.count ?? 0,
    };
  }

  async markNotificationRead(id: string, userId: string, readAt: string): Promise<Notification | null> {
    const updated = check(
      await this.db
        .from('notifications')
        .update({ read_at: readAt })
        .eq('id', id)
        .eq('recipient_id', userId)
        .is('read_at', null)
        .select('*')
        .maybeSingle(),
    );
    if (updated) return toNotification(updated as NotificationRow);
    const existing = check(
      await this.db.from('notifications').select('*').eq('id', id).eq('recipient_id', userId).maybeSingle(),
    );
    return existing ? toNotification(existing as NotificationRow) : null;
  }

  async markAllNotificationsRead(userId: string, readAt: string): Promise<number> {
    const data = check(
      await this.db
        .from('notifications')
        .update({ read_at: readAt })
        .eq('recipient_id', userId)
        .is('read_at', null)
        .select('id'),
    );
    return ((data ?? []) as unknown[]).length;
  }

  // -------------------------------------------------------------------------
  // Audit
  // -------------------------------------------------------------------------
  async addAudit(entry: NewAuditEntry): Promise<void> {
    check(
      await this.db.from('audit_log').insert({
        actor_id: entry.actorId,
        action: entry.action,
        target_type: entry.targetType,
        target_id: entry.targetId,
        reason: entry.reason ?? null,
      }),
    );
  }

  async listAudit(query: AuditQuery): Promise<Page<AuditEntry>> {
    let q = this.db.from('audit_log').select('*, profiles(display_name)', { count: 'exact' });
    if (query.action) q = q.eq('action', query.action);
    if (query.actorId) q = q.eq('actor_id', query.actorId);
    if (query.targetType) q = q.eq('target_type', query.targetType);
    if (query.targetId) q = q.eq('target_id', query.targetId);
    if (query.from) q = q.gte('created_at', query.from);
    if (query.to) q = q.lt('created_at', query.to);
    const [from, to] = rangeOf(query);
    const { data, error, count } = await q.order('created_at', { ascending: false }).range(from, to);
    if (error) fail(error);
    return {
      items: ((data ?? []) as unknown as AuditRow[]).map(toAudit),
      page: query.page,
      pageSize: query.pageSize,
      total: count ?? 0,
    };
  }

  // -------------------------------------------------------------------------
  // Statistics and settings
  // -------------------------------------------------------------------------
  async stats(from: string, to: string): Promise<AdminStats> {
    const data = check(await this.db.rpc('admin_stats', { p_from: from, p_to: to })) as AdminStats;
    return { ...data, noShowRate: Number(data.noShowRate) };
  }

  async getSettings(): Promise<AppSettings | null> {
    const data = check(
      await this.db.from('app_settings').select('checkin_grace_minutes, reminder_minutes').maybeSingle(),
    ) as { checkin_grace_minutes: number; reminder_minutes: number } | null;
    return data ? { checkinGraceMinutes: data.checkin_grace_minutes, reminderMinutes: data.reminder_minutes } : null;
  }
}
