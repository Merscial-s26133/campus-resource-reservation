// API response shapes (spec section 10).

export type UserRole = 'member' | 'manager' | 'admin';
export type AccountStatus = 'active' | 'suspended';
export type ApprovalMode = 'auto' | 'manual';
export type Theme = 'system' | 'light' | 'dark';
export type BookingStatus =
  | 'pending'
  | 'confirmed'
  | 'rejected'
  | 'cancelled'
  | 'expired'
  | 'completed'
  | 'no_show';

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface Me {
  id: string;
  displayName: string;
  email: string;
  role: UserRole;
  accountStatus: AccountStatus;
  suspensionReason: string | null;
  theme: Theme;
  createdAt: string;
  managedResourceIds: string[];
}

export type UserSummary = Omit<Me, 'managedResourceIds'>;

export interface Category {
  id: string;
  name: string;
  resourceCount?: number;
}

export interface ResourceSummary {
  id: string;
  name: string;
  category: Category;
  location: string;
  capacity: number;
  approvalMode: ApprovalMode;
  isActive: boolean;
  imageUrl: string | null;
}

export interface OpeningWindow {
  weekday: number;
  opensAt: string;
  closesAt: string;
}

export interface ResourceDetail {
  id: string;
  categoryId: string;
  category: Category;
  name: string;
  description: string;
  location: string;
  capacity: number;
  approvalMode: ApprovalMode;
  slotMinutes: 15 | 30 | 60;
  minDurationMinutes: number;
  maxDurationMinutes: number;
  maxAdvanceDays: number;
  isActive: boolean;
  images: { id: string; url: string; position: number }[];
  openingHours: OpeningWindow[];
  timezone: string;
  canManage: boolean;
  managers?: { id: string; displayName: string }[];
}

export interface Period {
  startTime: string;
  endTime: string;
}

export interface Availability {
  resourceId: string;
  from: string;
  to: string;
  timezone: string;
  open: Period[];
  busy: Period[];
  blackouts: Period[];
  free: Period[];
}

export interface Blackout extends Period {
  id: string;
  resourceId: string;
  reason: string;
}

export interface Booking extends Period {
  id: string;
  resourceId: string;
  userId: string;
  purpose: string;
  attendees: number;
  status: BookingStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  checkedInAt: string | null;
  createdAt: string;
  updatedAt: string;
  resourceName?: string;
  userDisplayName?: string;
}

export interface BookingDetail extends Booking {
  resourceName: string;
  resourceLocation: string;
  checkInGraceMinutes: number;
  permissions: { canCancel: boolean; canEdit: boolean; canCheckIn: boolean; canDecide: boolean };
}

export type NotificationType =
  | 'booking_confirmed'
  | 'booking_pending_approval'
  | 'booking_approved'
  | 'booking_rejected'
  | 'booking_cancelled'
  | 'booking_expired'
  | 'booking_no_show'
  | 'booking_reminder';

export interface AppNotification {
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
  actorName: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  reason: string | null;
  createdAt: string;
}

export interface AdminStats {
  from: string;
  to: string;
  users: number;
  activeResources: number;
  bookingsByStatus: Partial<Record<BookingStatus, number>>;
  noShowRate: number;
  topResources: { resourceId: string; name: string; bookings: number }[];
}

export interface ApiErrorBody {
  error: { code: string; message: string; details: unknown[] };
}
