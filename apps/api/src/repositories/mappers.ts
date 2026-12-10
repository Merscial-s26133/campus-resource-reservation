// Row shapes returned by PostgreSQL (snake_case) and their domain mappings.
import { normalizeTime } from '../domain/openingHours.js';
import type {
  AuditEntry,
  Blackout,
  Booking,
  BookingView,
  Category,
  Notification,
  Profile,
  Resource,
  ResourceImage,
  ResourceOpeningWindow,
} from '../domain/types.js';

export interface ProfileRow {
  id: string;
  display_name: string;
  email: string;
  role: Profile['role'];
  account_status: Profile['accountStatus'];
  suspension_reason: string | null;
  theme: Profile['theme'];
  created_at: string;
}

export interface ResourceRow {
  id: string;
  category_id: string;
  name: string;
  description: string;
  location: string;
  capacity: number;
  approval_mode: Resource['approvalMode'];
  slot_minutes: Resource['slotMinutes'];
  min_duration_minutes: number;
  max_duration_minutes: number;
  max_advance_days: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ImageRow {
  id: string;
  resource_id: string;
  storage_path: string;
  position: number;
}

export interface OpeningRow {
  resource_id: string;
  weekday: number;
  opens_at: string;
  closes_at: string;
}

export interface BlackoutRow {
  id: string;
  resource_id: string;
  start_time: string;
  end_time: string;
  reason: string;
  created_by: string | null;
}

export interface BookingRow {
  id: string;
  resource_id: string;
  user_id: string;
  start_time: string;
  end_time: string;
  purpose: string;
  attendees: number;
  status: Booking['status'];
  decided_by: string | null;
  decided_at: string | null;
  decision_reason: string | null;
  checked_in_at: string | null;
  created_at: string;
  updated_at: string;
  resources?: { name: string } | null;
  profiles?: { display_name: string } | null;
}

export interface NotificationRow {
  id: string;
  recipient_id: string;
  type: Notification['type'];
  title: string;
  body: string;
  booking_id: string | null;
  resource_id: string | null;
  read_at: string | null;
  created_at: string;
}

export interface AuditRow {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  reason: string | null;
  created_at: string;
  profiles?: { display_name: string } | null;
}

/** PostgreSQL timestamps come back as "+00:00"; the API always returns "Z". */
export function iso(value: string): string;
export function iso(value: string | null): string | null;
export function iso(value: string | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

export const toProfile = (r: ProfileRow): Profile => ({
  id: r.id,
  displayName: r.display_name,
  email: r.email,
  role: r.role,
  accountStatus: r.account_status,
  suspensionReason: r.suspension_reason,
  theme: r.theme,
  createdAt: iso(r.created_at),
});

export const toCategory = (r: { id: string; name: string }): Category => ({ id: r.id, name: r.name });

export const toResource = (r: ResourceRow): Resource => ({
  id: r.id,
  categoryId: r.category_id,
  name: r.name,
  description: r.description,
  location: r.location,
  capacity: r.capacity,
  approvalMode: r.approval_mode,
  slotMinutes: r.slot_minutes,
  minDurationMinutes: r.min_duration_minutes,
  maxDurationMinutes: r.max_duration_minutes,
  maxAdvanceDays: r.max_advance_days,
  isActive: r.is_active,
  createdBy: r.created_by,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});

export function fromResourcePatch(p: Partial<Resource>): Record<string, unknown> {
  const map: Record<string, string> = {
    categoryId: 'category_id',
    name: 'name',
    description: 'description',
    location: 'location',
    capacity: 'capacity',
    approvalMode: 'approval_mode',
    slotMinutes: 'slot_minutes',
    minDurationMinutes: 'min_duration_minutes',
    maxDurationMinutes: 'max_duration_minutes',
    maxAdvanceDays: 'max_advance_days',
    isActive: 'is_active',
    createdBy: 'created_by',
  };
  const row: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(map)) {
    const value = (p as Record<string, unknown>)[key];
    if (value !== undefined) row[column] = value;
  }
  return row;
}

export const toImage = (r: ImageRow): ResourceImage => ({
  id: r.id,
  resourceId: r.resource_id,
  storagePath: r.storage_path,
  position: r.position,
});

export const toOpening = (r: OpeningRow): ResourceOpeningWindow => ({
  resourceId: r.resource_id,
  weekday: r.weekday,
  opensAt: normalizeTime(r.opens_at),
  closesAt: normalizeTime(r.closes_at),
});

export const toBlackout = (r: BlackoutRow): Blackout => ({
  id: r.id,
  resourceId: r.resource_id,
  startTime: iso(r.start_time),
  endTime: iso(r.end_time),
  reason: r.reason,
  createdBy: r.created_by,
});

export const toBooking = (r: BookingRow): Booking => ({
  id: r.id,
  resourceId: r.resource_id,
  userId: r.user_id,
  startTime: iso(r.start_time),
  endTime: iso(r.end_time),
  purpose: r.purpose,
  attendees: r.attendees,
  status: r.status,
  decidedBy: r.decided_by,
  decidedAt: iso(r.decided_at),
  decisionReason: r.decision_reason,
  checkedInAt: iso(r.checked_in_at),
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});

export const toBookingView = (r: BookingRow): BookingView => ({
  ...toBooking(r),
  resourceName: r.resources?.name ?? '',
  ...(r.profiles ? { userDisplayName: r.profiles.display_name } : {}),
});

export function fromBookingPatch(p: Partial<Booking>): Record<string, unknown> {
  const map: Record<string, string> = {
    status: 'status',
    purpose: 'purpose',
    attendees: 'attendees',
    decidedBy: 'decided_by',
    decidedAt: 'decided_at',
    decisionReason: 'decision_reason',
    checkedInAt: 'checked_in_at',
  };
  const row: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(map)) {
    const value = (p as Record<string, unknown>)[key];
    if (value !== undefined) row[column] = value;
  }
  return row;
}

export const toNotification = (r: NotificationRow): Notification => ({
  id: r.id,
  recipientId: r.recipient_id,
  type: r.type,
  title: r.title,
  body: r.body,
  bookingId: r.booking_id,
  resourceId: r.resource_id,
  readAt: iso(r.read_at),
  createdAt: iso(r.created_at),
});

export const toAudit = (r: AuditRow): AuditEntry => ({
  id: r.id,
  actorId: r.actor_id,
  actorName: r.profiles?.display_name ?? null,
  action: r.action,
  targetType: r.target_type,
  targetId: r.target_id,
  reason: r.reason,
  createdAt: iso(r.created_at),
});

/** Removes characters that have a meaning in PostgREST filter syntax. */
export function sanitizeSearch(term: string): string {
  return term
    .replace(/[^\p{L}\p{N}\s\-.'@_]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}
