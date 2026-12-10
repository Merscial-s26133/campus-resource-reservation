// Booking use cases (FR-21 .. FR-38).
import type { AppDeps } from '../deps.js';
import {
  canEditBooking,
  checkInError,
  initialStatus,
  validateBooking,
} from '../domain/bookingRules.js';
import { actorFor, canViewBooking, staffActorFor } from '../domain/permissions.js';
import { transitionError, type TransitionActor } from '../domain/transitions.js';
import type { Booking, BookingStatus, BookingView, Profile } from '../domain/types.js';
import type { AppError} from '../lib/errors.js';
import { PG, bookingRuleError, errors, isDbError } from '../lib/errors.js';
import type { Page } from '../repositories/types.js';
import type { AuditService } from './audit.service.js';
import type { NotificationsService } from './notifications.service.js';

export interface CreateBookingInput {
  resourceId: string;
  startTime: string;
  endTime: string;
  purpose: string;
  attendees: number;
}

export interface BookingListInput {
  statuses?: BookingStatus[];
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

const TRANSITION_MESSAGES: Record<string, string> = {
  INVALID_TRANSITION: 'This booking can no longer change to that status.',
  NOT_ALLOWED_FOR_ACTOR: 'You are not allowed to make this change.',
  STARTED: 'This booking has already started.',
  REASON_REQUIRED: 'A reason is required.',
};

function transitionFailure(code: string): AppError {
  if (code === 'NOT_ALLOWED_FOR_ACTOR') return errors.forbidden(TRANSITION_MESSAGES[code]);
  if (code === 'REASON_REQUIRED') return errors.validation(TRANSITION_MESSAGES[code]);
  return errors.invalidTransition(TRANSITION_MESSAGES[code] ?? 'Invalid transition');
}

export class BookingsService {
  constructor(
    private readonly deps: AppDeps,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  private async graceMinutes(): Promise<number> {
    try {
      const settings = await this.deps.repo.getSettings();
      return settings?.checkinGraceMinutes ?? this.deps.config.checkinGraceMinutes;
    } catch {
      return this.deps.config.checkinGraceMinutes;
    }
  }

  /** FR-22, FR-23, FR-24, FR-21. */
  async create(user: Profile, input: CreateBookingInput): Promise<Booking> {
    const { repo, config } = this.deps;
    const now = this.deps.clock();
    const resource = await repo.getResource(input.resourceId);
    if (!resource || !resource.isActive) throw errors.notFound('Resource');

    const start = new Date(input.startTime);
    const end = new Date(input.endTime);
    const [openingHours, blackouts, activeBookingsCount] = await Promise.all([
      repo.listOpeningHours([resource.id]),
      repo.listBlackouts([resource.id], { from: start.toISOString(), to: end.toISOString() }),
      repo.countActiveBookings(user.id, now.toISOString()),
    ]);

    const rule = validateBooking(
      { start, end, attendees: input.attendees },
      {
        resource,
        openingHours,
        blackouts,
        activeBookingsCount,
        maxActiveBookings: config.maxActiveBookingsPerUser,
        now,
        timeZone: config.campusTimezone,
      },
    );
    if (rule) throw bookingRuleError(rule);

    let booking: Booking;
    try {
      // FR-21: insert and let the exclusion constraint decide. No prior check.
      booking = await repo.insertBooking({
        resourceId: resource.id,
        userId: user.id,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        purpose: input.purpose,
        attendees: input.attendees,
        status: initialStatus(resource.approvalMode),
      });
    } catch (error) {
      if (isDbError(error, PG.EXCLUSION_VIOLATION)) throw errors.overlap();
      throw error;
    }

    if (booking.status === 'confirmed') {
      await this.notifications.send([
        this.notifications.bookingNotice('booking_confirmed', user.id, booking, resource.name),
      ]);
    } else {
      const approvers = (await this.notifications.approversFor(resource.id)).filter((id) => id !== user.id);
      await this.notifications.send(
        approvers.map((id) => this.notifications.bookingNotice('booking_pending_approval', id, booking, resource.name)),
      );
    }
    return booking;
  }

  /** FR-26: the signed-in user's bookings. */
  listMine(user: Profile, input: BookingListInput): Promise<Page<BookingView>> {
    return this.deps.repo.listBookings({
      userId: user.id,
      statuses: input.statuses,
      from: input.from,
      to: input.to,
      page: input.page,
      pageSize: input.pageSize,
      order: input.statuses?.every((s) => s === 'pending' || s === 'confirmed') ? 'asc' : 'desc',
    });
  }

  /** Loads a booking the user may see (FR-29), with the actor role they play. */
  private async load(user: Profile, id: string) {
    const booking = await this.deps.repo.getBooking(id);
    if (!booking) throw errors.notFound('Booking');
    const isManager = user.role === 'manager' ? await this.deps.repo.isManager(booking.resourceId, user.id) : false;
    if (!canViewBooking(user, booking, isManager)) throw errors.forbidden('You cannot access this booking');
    return { booking, isManager };
  }

  async get(user: Profile, id: string) {
    const { booking, isManager } = await this.load(user, id);
    const resource = await this.deps.repo.getResource(booking.resourceId);
    const isOwner = booking.userId === user.id;
    const owner = isOwner ? null : await this.deps.repo.getProfile(booking.userId);
    const grace = await this.graceMinutes();
    return {
      ...booking,
      resourceName: resource?.name ?? '',
      resourceLocation: resource?.location ?? '',
      ...(owner ? { userDisplayName: owner.displayName } : {}),
      checkInGraceMinutes: grace,
      permissions: {
        canCancel: actorFor(user, booking, isManager) !== null,
        canEdit: isOwner && canEditBooking(booking, this.deps.clock()),
        canCheckIn: isOwner && checkInError(booking, this.deps.clock(), grace) === null,
        canDecide: booking.status === 'pending' && staffActorFor(user, isManager) !== null,
      },
    };
  }

  /** FR-28: owner changes purpose and attendees of a future booking. */
  async update(user: Profile, id: string, patch: { purpose?: string; attendees?: number }): Promise<Booking> {
    const { booking } = await this.load(user, id);
    if (booking.userId !== user.id) throw errors.forbidden('Only the owner can edit this booking');
    if (!canEditBooking(booking, this.deps.clock())) {
      throw errors.invalidTransition('Only future pending or confirmed bookings can be edited.');
    }
    if (patch.attendees !== undefined) {
      const resource = await this.deps.repo.getResource(booking.resourceId);
      if (resource && patch.attendees > resource.capacity) throw bookingRuleError('CAPACITY_EXCEEDED');
    }
    const updated = await this.deps.repo.updateBooking(id, ['pending', 'confirmed'], patch);
    if (!updated) throw errors.invalidTransition('This booking changed in the meantime.');
    return updated;
  }

  /** Applies a validated status change with a race-safe conditional update. */
  private async transition(
    booking: Booking,
    to: BookingStatus,
    actor: TransitionActor,
    user: Profile,
    reason: string | null,
    extra: Partial<Booking> = {},
  ): Promise<Booking> {
    const now = this.deps.clock();
    const problem = transitionError({
      from: booking.status,
      to,
      actor,
      startTime: new Date(booking.startTime),
      now,
      reason,
    });
    if (problem) throw transitionFailure(problem);
    const updated = await this.deps.repo.updateBooking(booking.id, [booking.status], {
      status: to,
      decidedBy: user.id,
      decidedAt: now.toISOString(),
      decisionReason: reason,
      ...extra,
    });
    if (!updated) throw errors.invalidTransition('This booking changed in the meantime. Refresh and try again.');
    return updated;
  }

  /** FR-27, FR-33: owner cancels; manager/admin cancels with a reason. */
  async cancel(user: Profile, id: string, reason: string | null): Promise<Booking> {
    const { booking, isManager } = await this.load(user, id);
    const actor = actorFor(user, booking, isManager);
    if (!actor) throw errors.forbidden('You cannot cancel this booking');
    if (actor !== 'owner' && user.accountStatus !== 'active') throw errors.suspended();
    const updated = await this.transition(booking, 'cancelled', actor, user, reason?.trim() || null);
    if (actor !== 'owner') {
      const resource = await this.deps.repo.getResource(booking.resourceId);
      await this.notifications.send([
        this.notifications.bookingNotice('booking_cancelled', booking.userId, updated, resource?.name ?? 'the resource', reason),
      ]);
      await this.audit.record({
        actorId: user.id,
        action: 'booking.cancelled_by_staff',
        targetType: 'booking',
        targetId: booking.id,
        reason,
      });
    }
    return updated;
  }

  /** FR-31, FR-32: approve a pending request. */
  async approve(user: Profile, id: string): Promise<Booking> {
    const { booking, isManager } = await this.load(user, id);
    const actor = staffActorFor(user, isManager);
    if (!actor) throw errors.forbidden('Only managers of this resource can decide');
    const updated = await this.transition(booking, 'confirmed', actor, user, null);
    const resource = await this.deps.repo.getResource(booking.resourceId);
    await this.notifications.send([
      this.notifications.bookingNotice('booking_approved', booking.userId, updated, resource?.name ?? 'the resource'),
    ]);
    await this.audit.record({ actorId: user.id, action: 'booking.approved', targetType: 'booking', targetId: id });
    return updated;
  }

  /** FR-31, FR-32: reject a pending request with a reason. */
  async reject(user: Profile, id: string, reason: string): Promise<Booking> {
    const { booking, isManager } = await this.load(user, id);
    const actor = staffActorFor(user, isManager);
    if (!actor) throw errors.forbidden('Only managers of this resource can decide');
    const updated = await this.transition(booking, 'rejected', actor, user, reason);
    const resource = await this.deps.repo.getResource(booking.resourceId);
    await this.notifications.send([
      this.notifications.bookingNotice('booking_rejected', booking.userId, updated, resource?.name ?? 'the resource', reason),
    ]);
    await this.audit.record({ actorId: user.id, action: 'booking.rejected', targetType: 'booking', targetId: id, reason });
    return updated;
  }

  /** FR-34: owner checks in from 10 minutes before start until start + grace. */
  async checkIn(user: Profile, id: string): Promise<Booking> {
    const { booking } = await this.load(user, id);
    if (booking.userId !== user.id) throw errors.forbidden('Only the owner can check in');
    const now = this.deps.clock();
    const problem = checkInError(booking, now, await this.graceMinutes());
    const messages: Record<string, string> = {
      NOT_CONFIRMED: 'Only confirmed bookings can be checked in.',
      ALREADY_CHECKED_IN: 'You have already checked in.',
      TOO_EARLY: 'Check-in opens 10 minutes before the start time.',
      TOO_LATE: 'The check-in period is over.',
    };
    if (problem) throw errors.invalidTransition(messages[problem] ?? 'Check-in is not possible');
    const updated = await this.deps.repo.updateBooking(id, ['confirmed'], { checkedInAt: now.toISOString() });
    if (!updated) throw errors.invalidTransition('This booking changed in the meantime.');
    return updated;
  }

  /** FR-31, FR-47: bookings on the resources the user manages (admins: all). */
  async listManaged(
    user: Profile,
    input: BookingListInput & { resourceId?: string },
  ): Promise<Page<BookingView>> {
    let resourceIds: string[] | undefined;
    if (user.role === 'admin') {
      resourceIds = input.resourceId ? [input.resourceId] : undefined;
    } else {
      const managed = await this.deps.repo.managedResourceIds(user.id);
      if (input.resourceId && !managed.includes(input.resourceId)) {
        throw errors.forbidden('You do not manage this resource');
      }
      resourceIds = input.resourceId ? [input.resourceId] : managed;
    }
    return this.deps.repo.listBookings({
      resourceIds,
      statuses: input.statuses,
      from: input.from,
      to: input.to,
      page: input.page,
      pageSize: input.pageSize,
      order: 'asc',
      includeUser: true,
    });
  }
}
