// Data access contract. Services depend on this interface only.
// SupabaseRepository is the production implementation; MemoryRepository
// backs the Supertest suite. Implementations throw DbError with the
// PostgreSQL SQLSTATE so services can map constraint violations.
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
  NotificationType,
  OpeningWindow,
  Profile,
  Resource,
  ResourceImage,
  ResourceOpeningWindow,
  Theme,
  TimePeriod,
  UserRole,
} from '../domain/types.js';

export interface PageQuery {
  page: number;
  pageSize: number;
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface ProfileQuery extends PageQuery {
  search?: string;
  role?: UserRole;
  status?: Profile['accountStatus'];
}

export interface ResourceFilter {
  search?: string;
  categoryId?: string;
  minCapacity?: number;
  includeInactive?: boolean;
  ids?: string[];
}

export type NewResource = Omit<Resource, 'id' | 'createdAt' | 'updatedAt' | 'isActive'> & {
  isActive?: boolean;
};

export type ResourcePatch = Partial<
  Omit<Resource, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>
>;

export interface NewBooking {
  resourceId: string;
  userId: string;
  startTime: string;
  endTime: string;
  purpose: string;
  attendees: number;
  status: BookingStatus;
}

export type BookingPatch = Partial<
  Pick<
    Booking,
    'status' | 'purpose' | 'attendees' | 'decidedBy' | 'decidedAt' | 'decisionReason' | 'checkedInAt'
  >
>;

export interface BookingQuery extends PageQuery {
  userId?: string;
  resourceIds?: string[];
  statuses?: BookingStatus[];
  /** Bookings ending after this instant. */
  from?: string;
  /** Bookings starting before this instant. */
  to?: string;
  order?: 'asc' | 'desc';
  includeUser?: boolean;
}

export interface NewNotification {
  recipientId: string;
  type: NotificationType;
  title: string;
  body: string;
  bookingId?: string | null;
  resourceId?: string | null;
}

export interface NotificationQuery extends PageQuery {
  unreadOnly?: boolean;
}

export interface NewAuditEntry {
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  reason?: string | null;
}

export interface AuditQuery extends PageQuery {
  action?: string;
  actorId?: string;
  targetType?: string;
  targetId?: string;
  from?: string;
  to?: string;
}

export interface NewBlackout {
  resourceId: string;
  startTime: string;
  endTime: string;
  reason: string;
  createdBy: string;
}

export type CreateBlackoutResult =
  | { status: 'conflict'; conflicts: (TimePeriod & { id: string; status: BookingStatus })[] }
  | { status: 'created'; blackout: Blackout; cancelledCount: number };

export interface ManagerSummary {
  id: string;
  displayName: string;
}

export interface Repository {
  // Profiles
  getProfile(id: string): Promise<Profile | null>;
  updateProfile(id: string, patch: { displayName?: string; theme?: Theme }): Promise<Profile | null>;
  listProfiles(query: ProfileQuery): Promise<Page<Profile>>;
  setRole(id: string, role: UserRole): Promise<Profile | null>;
  /** Suspends the user, cancels their future bookings, notifies, audits. Returns cancelled count. */
  suspendUser(id: string, actorId: string, reason: string): Promise<number>;
  reactivateUser(id: string): Promise<Profile | null>;
  listActiveAdminIds(): Promise<string[]>;

  // Categories
  listCategories(): Promise<(Category & { resourceCount: number })[]>;
  getCategory(id: string): Promise<Category | null>;
  createCategory(name: string): Promise<Category>;
  renameCategory(id: string, name: string): Promise<Category | null>;
  deleteCategory(id: string): Promise<boolean>;

  // Resources
  listResources(filter: ResourceFilter, page: PageQuery | null): Promise<Page<Resource>>;
  getResource(id: string): Promise<Resource | null>;
  createResource(input: NewResource): Promise<Resource>;
  updateResource(id: string, patch: ResourcePatch): Promise<Resource | null>;

  listImages(resourceIds: string[]): Promise<ResourceImage[]>;
  addImage(resourceId: string, storagePath: string, position: number): Promise<ResourceImage>;
  deleteImage(imageId: string): Promise<boolean>;

  listOpeningHours(resourceIds: string[]): Promise<ResourceOpeningWindow[]>;
  replaceOpeningHours(resourceId: string, windows: OpeningWindow[]): Promise<void>;

  listBlackouts(resourceIds: string[], range?: { from?: string; to?: string }): Promise<Blackout[]>;
  getBlackout(id: string): Promise<Blackout | null>;
  createBlackout(input: NewBlackout, confirm: boolean): Promise<CreateBlackoutResult>;
  deleteBlackout(id: string): Promise<boolean>;

  listManagers(resourceId: string): Promise<ManagerSummary[]>;
  isManager(resourceId: string, userId: string): Promise<boolean>;
  managedResourceIds(userId: string): Promise<string[]>;
  addManager(resourceId: string, userId: string): Promise<void>;
  removeManager(resourceId: string, userId: string): Promise<boolean>;
  removeAllAssignments(userId: string): Promise<void>;

  // Bookings
  /** Throws DbError 23P01 when the exclusion constraint rejects the row. */
  insertBooking(input: NewBooking): Promise<Booking>;
  getBooking(id: string): Promise<Booking | null>;
  listBookings(query: BookingQuery): Promise<Page<BookingView>>;
  countActiveBookings(userId: string, now: string): Promise<number>;
  /** Active (pending/confirmed) periods without identity (FR-30). */
  listBusyPeriods(resourceIds: string[], from: string, to: string): Promise<(TimePeriod & { resourceId: string })[]>;
  /**
   * Conditional update: applies the patch only when the booking is currently in
   * one of `expectedStatuses`. Returns null when it is not (lost race).
   */
  updateBooking(id: string, expectedStatuses: BookingStatus[], patch: BookingPatch): Promise<Booking | null>;

  // Notifications
  createNotifications(rows: NewNotification[]): Promise<void>;
  listNotifications(userId: string, query: NotificationQuery): Promise<Page<Notification> & { unread: number }>;
  markNotificationRead(id: string, userId: string, readAt: string): Promise<Notification | null>;
  markAllNotificationsRead(userId: string, readAt: string): Promise<number>;

  // Audit
  addAudit(entry: NewAuditEntry): Promise<void>;
  listAudit(query: AuditQuery): Promise<Page<AuditEntry>>;

  // Statistics and settings
  stats(from: string, to: string): Promise<AdminStats>;
  getSettings(): Promise<AppSettings | null>;
}
