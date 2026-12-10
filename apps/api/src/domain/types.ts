// Domain types shared by services, repositories and routes.
// Timestamps are ISO 8601 strings in UTC at the boundaries; domain functions
// work with Date objects.

export const USER_ROLES = ['member', 'manager', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ACCOUNT_STATUSES = ['active', 'suspended'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const APPROVAL_MODES = ['auto', 'manual'] as const;
export type ApprovalMode = (typeof APPROVAL_MODES)[number];

export const BOOKING_STATUSES = [
  'pending',
  'confirmed',
  'rejected',
  'cancelled',
  'expired',
  'completed',
  'no_show',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Statuses that hold a time slot (FR-21). */
export const ACTIVE_BOOKING_STATUSES: readonly BookingStatus[] = ['pending', 'confirmed'];

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export const NOTIFICATION_TYPES = [
  'booking_confirmed',
  'booking_pending_approval',
  'booking_approved',
  'booking_rejected',
  'booking_cancelled',
  'booking_expired',
  'booking_no_show',
  'booking_reminder',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface Profile {
  id: string;
  displayName: string;
  email: string;
  role: UserRole;
  accountStatus: AccountStatus;
  suspensionReason: string | null;
  theme: Theme;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
}

export interface BookingRules {
  approvalMode: ApprovalMode;
  slotMinutes: 15 | 30 | 60;
  minDurationMinutes: number;
  maxDurationMinutes: number;
  maxAdvanceDays: number;
}

export interface Resource extends BookingRules {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  location: string;
  capacity: number;
  isActive: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ResourceImage {
  id: string;
  resourceId: string;
  storagePath: string;
  position: number;
}

/** Weekly opening window. weekday: 0 = Sunday ... 6 = Saturday. Times "HH:mm". */
export interface OpeningWindow {
  weekday: number;
  opensAt: string;
  closesAt: string;
}

export interface ResourceOpeningWindow extends OpeningWindow {
  resourceId: string;
}

export interface Blackout {
  id: string;
  resourceId: string;
  startTime: string;
  endTime: string;
  reason: string;
  createdBy: string | null;
}

export interface Booking {
  id: string;
  resourceId: string;
  userId: string;
  startTime: string;
  endTime: string;
  purpose: string;
  attendees: number;
  status: BookingStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  checkedInAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Booking enriched for lists: the resource name and, for staff, the booker. */
export interface BookingView extends Booking {
  resourceName: string;
  userDisplayName?: string;
}

export interface Notification {
  id: string;
  recipientId: string;
  type: NotificationType;
  title: string;
  body: string;
  bookingId: string | null;
  resourceId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  actorId: string | null;
  actorName?: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  reason: string | null;
  createdAt: string;
}

export interface TimePeriod {
  startTime: string;
  endTime: string;
}

export interface AdminStats {
  users: number;
  activeResources: number;
  bookingsByStatus: Partial<Record<BookingStatus, number>>;
  noShowRate: number;
  topResources: { resourceId: string; name: string; bookings: number }[];
}

export interface AppSettings {
  checkinGraceMinutes: number;
  reminderMinutes: number;
}
