// Data hooks (TanStack Query) for every API endpoint used by the UI.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/apiClient';
import type {
  AdminStats,
  AppNotification,
  AuditEntry,
  Availability,
  Blackout,
  Booking,
  BookingDetail,
  BookingStatus,
  Category,
  Me,
  OpeningWindow,
  Page,
  ResourceDetail,
  ResourceSummary,
  UserRole,
  UserSummary,
} from '../lib/types';

const V1 = '/api/v1';

// ------------------------------------------------------------------ Catalogue
export interface ResourceFilters {
  q?: string;
  categoryId?: string;
  minCapacity?: number;
  availableFrom?: string;
  availableTo?: string;
  includeInactive?: boolean;
  page?: number;
  pageSize?: number;
}

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: () => api.get<{ items: Category[] }>(`${V1}/categories`).then((r) => r.items),
    staleTime: 5 * 60_000,
  });
}

export function useResources(filters: ResourceFilters) {
  return useQuery({
    queryKey: ['resources', filters],
    queryFn: ({ signal }) => api.get<Page<ResourceSummary>>(`${V1}/resources`, { ...filters }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useResource(id: string | undefined) {
  return useQuery({
    queryKey: ['resource', id],
    queryFn: () => api.get<ResourceDetail>(`${V1}/resources/${id}`),
    enabled: !!id,
  });
}

export function useAvailability(id: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: ['availability', id, from, to],
    queryFn: () => api.get<Availability>(`${V1}/resources/${id}/availability`, { from, to }),
    enabled: !!id,
    refetchInterval: 60_000,
  });
}

export function useBlackouts(id: string | undefined) {
  return useQuery({
    queryKey: ['blackouts', id],
    queryFn: () =>
      api
        .get<{ items: Blackout[] }>(`${V1}/resources/${id}/blackouts`, { from: new Date().toISOString() })
        .then((r) => r.items),
    enabled: !!id,
  });
}

// ------------------------------------------------------------------- Bookings
export interface BookingFilters {
  status?: BookingStatus[];
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

const statusParam = (s?: BookingStatus[]) => (s && s.length ? s.join(',') : undefined);

export function useMyBookings(filters: BookingFilters, enabled = true) {
  return useQuery({
    queryKey: ['bookings', 'mine', filters],
    queryFn: () =>
      api.get<Page<Booking>>(`${V1}/bookings`, { ...filters, status: statusParam(filters.status) }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useBooking(id: string | undefined) {
  return useQuery({
    queryKey: ['booking', id],
    queryFn: () => api.get<BookingDetail>(`${V1}/bookings/${id}`),
    enabled: !!id,
  });
}

export function useManagedBookings(filters: BookingFilters & { resourceId?: string }, enabled = true) {
  return useQuery({
    queryKey: ['bookings', 'managed', filters],
    queryFn: () =>
      api.get<Page<Booking>>(`${V1}/manager/bookings`, { ...filters, status: statusParam(filters.status) }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** Invalidates everything a booking change can affect. */
function useBookingInvalidation() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['bookings'] }),
      qc.invalidateQueries({ queryKey: ['booking'] }),
      qc.invalidateQueries({ queryKey: ['availability'] }),
      qc.invalidateQueries({ queryKey: ['notifications'] }),
    ]);
}

export function useCreateBooking() {
  const invalidate = useBookingInvalidation();
  return useMutation({
    mutationFn: (body: { resourceId: string; startTime: string; endTime: string; purpose: string; attendees: number }) =>
      api.post<Booking>(`${V1}/bookings`, body),
    onSettled: invalidate,
  });
}

export function useBookingAction() {
  const invalidate = useBookingInvalidation();
  return useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: 'cancel' | 'approve' | 'reject' | 'check-in'; reason?: string }) =>
      api.post<Booking>(`${V1}/bookings/${id}/${action}`, reason ? { reason } : {}),
    onSettled: invalidate,
  });
}

export function useUpdateBooking() {
  const invalidate = useBookingInvalidation();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; purpose?: string; attendees?: number }) =>
      api.patch<Booking>(`${V1}/bookings/${id}`, body),
    onSettled: invalidate,
  });
}

// -------------------------------------------------------------- Notifications
export function useNotifications(page = 1, enabled = true) {
  return useQuery({
    queryKey: ['notifications', page],
    queryFn: () => api.get<Page<AppNotification> & { unread: number }>(`${V1}/notifications`, { page, pageSize: 20 }),
    enabled,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string | 'all') =>
      id === 'all' ? api.post(`${V1}/notifications/read-all`) : api.post(`${V1}/notifications/${id}/read`),
    onSettled: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

// --------------------------------------------------------- Resource management
function useResourceInvalidation() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['resource'] }),
      qc.invalidateQueries({ queryKey: ['resources'] }),
      qc.invalidateQueries({ queryKey: ['availability'] }),
      qc.invalidateQueries({ queryKey: ['blackouts'] }),
      qc.invalidateQueries({ queryKey: ['categories'] }),
    ]);
}

export type ResourceInput = {
  categoryId: string;
  name: string;
  description: string;
  location: string;
  capacity: number;
  approvalMode: 'auto' | 'manual';
  slotMinutes: 15 | 30 | 60;
  minDurationMinutes: number;
  maxDurationMinutes: number;
  maxAdvanceDays: number;
};

export function useCreateResource() {
  const invalidate = useResourceInvalidation();
  return useMutation({
    mutationFn: (body: ResourceInput & { openingHours?: OpeningWindow[] }) =>
      api.post<ResourceDetail>(`${V1}/resources`, body),
    onSettled: invalidate,
  });
}

export function useUpdateResource(id: string) {
  const invalidate = useResourceInvalidation();
  return useMutation({
    mutationFn: (body: Partial<ResourceInput> & { isActive?: boolean }) =>
      api.patch<ResourceDetail>(`${V1}/resources/${id}`, body),
    onSettled: invalidate,
  });
}

export function useDeactivateResource() {
  const invalidate = useResourceInvalidation();
  return useMutation({
    mutationFn: (id: string) => api.post<ResourceDetail>(`${V1}/resources/${id}/deactivate`),
    onSettled: invalidate,
  });
}

export function useOpeningHours(id: string) {
  const invalidate = useResourceInvalidation();
  return useMutation({
    mutationFn: (openingHours: OpeningWindow[]) =>
      api.put<{ openingHours: OpeningWindow[] }>(`${V1}/resources/${id}/opening-hours`, { openingHours }),
    onSettled: invalidate,
  });
}

export function useImageUpload(id: string) {
  const invalidate = useResourceInvalidation();
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('image', file);
      return api.upload<{ id: string; url: string }>(`${V1}/resources/${id}/images`, form);
    },
    onSettled: invalidate,
  });
}

export function useImageDelete(id: string) {
  const invalidate = useResourceInvalidation();
  return useMutation({
    mutationFn: (imageId: string) => api.delete(`${V1}/resources/${id}/images/${imageId}`),
    onSettled: invalidate,
  });
}

export function useCreateBlackout(id: string) {
  const invalidate = useResourceInvalidation();
  const invalidateBookings = useBookingInvalidation();
  return useMutation({
    mutationFn: ({ confirm, ...body }: { startTime: string; endTime: string; reason: string; confirm?: boolean }) =>
      api.post<{ status: 'created'; cancelledCount: number }>(
        `${V1}/resources/${id}/blackouts`,
        body,
        confirm ? { confirm: true } : undefined,
      ),
    onSettled: () => Promise.all([invalidate(), invalidateBookings()]),
  });
}

export function useDeleteBlackout(id: string) {
  const invalidate = useResourceInvalidation();
  return useMutation({
    mutationFn: (blackoutId: string) => api.delete(`${V1}/resources/${id}/blackouts/${blackoutId}`),
    onSettled: invalidate,
  });
}

export function useManagerAssignment(id: string) {
  const invalidate = useResourceInvalidation();
  return useMutation({
    mutationFn: ({ userId, remove }: { userId: string; remove?: boolean }) =>
      remove
        ? api.delete<{ managers: unknown[] }>(`${V1}/resources/${id}/managers/${userId}`)
        : api.put<{ managers: unknown[] }>(`${V1}/resources/${id}/managers/${userId}`),
    onSettled: invalidate,
  });
}

// ----------------------------------------------------------------- Categories
export function useCategoryMutations() {
  const invalidate = useResourceInvalidation();
  const create = useMutation({
    mutationFn: (name: string) => api.post<Category>(`${V1}/categories`, { name }),
    onSettled: invalidate,
  });
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => api.patch<Category>(`${V1}/categories/${id}`, { name }),
    onSettled: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`${V1}/categories/${id}`),
    onSettled: invalidate,
  });
  return { create, rename, remove };
}

// ---------------------------------------------------------------------- Admin
export function useUsers(filters: { q?: string; role?: UserRole; status?: string; page?: number }) {
  return useQuery({
    queryKey: ['admin', 'users', filters],
    queryFn: () => api.get<Page<UserSummary>>(`${V1}/admin/users`, { ...filters, pageSize: 20 }),
    placeholderData: keepPreviousData,
  });
}

export function useUserMutations() {
  const qc = useQueryClient();
  const invalidate = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['admin'] }),
      qc.invalidateQueries({ queryKey: ['bookings'] }),
      qc.invalidateQueries({ queryKey: ['resource'] }),
    ]);
  const role = useMutation({
    mutationFn: ({ id, role }: { id: string; role: UserRole }) =>
      api.patch<UserSummary>(`${V1}/admin/users/${id}/role`, { role }),
    onSettled: invalidate,
  });
  const suspend = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.post<{ cancelledBookings: number }>(`${V1}/admin/users/${id}/suspend`, { reason }),
    onSettled: invalidate,
  });
  const reactivate = useMutation({
    mutationFn: (id: string) => api.post<UserSummary>(`${V1}/admin/users/${id}/reactivate`),
    onSettled: invalidate,
  });
  return { role, suspend, reactivate };
}

export function useStats(from: string, to: string) {
  return useQuery({
    queryKey: ['admin', 'stats', from, to],
    queryFn: () => api.get<AdminStats>(`${V1}/admin/stats`, { from, to }),
  });
}

export function useAuditLog(filters: { action?: string; targetType?: string; from?: string; to?: string; page?: number }) {
  return useQuery({
    queryKey: ['admin', 'audit', filters],
    queryFn: () => api.get<Page<AuditEntry>>(`${V1}/admin/audit-log`, { ...filters, pageSize: 25 }),
    placeholderData: keepPreviousData,
  });
}

// -------------------------------------------------------------------- Profile
export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { displayName?: string; theme?: Me['theme'] }) => api.patch<Me>(`${V1}/me`, body),
    onSuccess: (me) => qc.setQueryData(['me', me.id], me),
  });
}
