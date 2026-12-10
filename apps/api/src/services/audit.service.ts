// Audit trail (FR-44, NFR-12).
import type { AppDeps } from '../deps.js';
import type { NewAuditEntry } from '../repositories/types.js';

export const AUDIT_ACTIONS = [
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
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export class AuditService {
  constructor(private readonly deps: AppDeps) {}

  /** Records an action. A failure is logged loudly but does not undo the action. */
  async record(entry: NewAuditEntry & { action: AuditAction }): Promise<void> {
    try {
      await this.deps.repo.addAudit(entry);
    } catch (error) {
      this.deps.logger.error('Audit entry could not be stored', {
        action: entry.action,
        targetId: entry.targetId,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
