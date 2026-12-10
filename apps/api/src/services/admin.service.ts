// Administration (FR-07, FR-43 .. FR-45, FR-48) and the current profile.
import type { AppDeps } from '../deps.js';
import type { Profile, Theme, UserRole } from '../domain/types.js';
import { errors } from '../lib/errors.js';
import type { AuditQuery, ProfileQuery } from '../repositories/types.js';
import type { AuditService } from './audit.service.js';

export class AdminService {
  constructor(
    private readonly deps: AppDeps,
    private readonly audit: AuditService,
  ) {}

  /** GET /me: profile, role and managed resources. */
  async me(user: Profile) {
    const managedResourceIds =
      user.role === 'manager' || user.role === 'admin' ? await this.deps.repo.managedResourceIds(user.id) : [];
    return { ...user, managedResourceIds };
  }

  /** FR-05: display name and theme. */
  async updateMe(user: Profile, patch: { displayName?: string; theme?: Theme }) {
    const updated = await this.deps.repo.updateProfile(user.id, patch);
    if (!updated) throw errors.notFound('Profile');
    return this.me(updated);
  }

  listUsers(query: ProfileQuery) {
    return this.deps.repo.listProfiles(query);
  }

  /** FR-43: role change. Demotion to member removes manager assignments. */
  async changeRole(admin: Profile, userId: string, role: UserRole) {
    if (admin.id === userId) throw errors.forbidden('You cannot change your own role');
    const target = await this.deps.repo.getProfile(userId);
    if (!target) throw errors.notFound('User');
    const previousRole = target.role;
    if (previousRole === role) return target;
    const updated = await this.deps.repo.setRole(userId, role);
    if (!updated) throw errors.notFound('User');
    if (role === 'member') await this.deps.repo.removeAllAssignments(userId);
    await this.audit.record({
      actorId: admin.id,
      action: 'user.role_changed',
      targetType: 'user',
      targetId: userId,
      reason: `${previousRole} -> ${role}`,
    });
    return updated;
  }

  /** FR-07, FR-43: suspension cancels future bookings (atomic SQL function). */
  async suspend(admin: Profile, userId: string, reason: string) {
    if (admin.id === userId) throw errors.forbidden('You cannot suspend yourself');
    const target = await this.deps.repo.getProfile(userId);
    if (!target) throw errors.notFound('User');
    if (target.accountStatus === 'suspended') {
      throw errors.invalidTransition('This account is already suspended');
    }
    const cancelledBookings = await this.deps.repo.suspendUser(userId, admin.id, reason);
    const profile = await this.deps.repo.getProfile(userId);
    return { user: profile, cancelledBookings };
  }

  async reactivate(admin: Profile, userId: string) {
    const target = await this.deps.repo.getProfile(userId);
    if (!target) throw errors.notFound('User');
    if (target.accountStatus === 'active') return target;
    const updated = await this.deps.repo.reactivateUser(userId);
    await this.audit.record({ actorId: admin.id, action: 'user.reactivated', targetType: 'user', targetId: userId });
    return updated;
  }

  /** FR-48: statistics for a period (default: the last 30 days). */
  stats(from: string, to: string) {
    return this.deps.repo.stats(from, to);
  }

  /** FR-45 */
  auditLog(query: AuditQuery) {
    return this.deps.repo.listAudit(query);
  }
}
