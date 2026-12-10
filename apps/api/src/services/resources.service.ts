// Catalogue and resource management (FR-08 .. FR-20, FR-25, FR-30).
import { randomUUID } from 'node:crypto';
import type { AppDeps } from '../deps.js';
import { computeAvailability, isPeriodAvailable } from '../domain/availability.js';
import {
  IMAGE_EXTENSIONS,
  MAX_IMAGES_PER_RESOURCE,
  detectImageMime,
  nextImagePosition,
} from '../domain/images.js';
import { openingHoursProblem } from '../domain/openingHours.js';
import { canManageResource } from '../domain/permissions.js';
import type { OpeningWindow, Profile, Resource, ResourceImage } from '../domain/types.js';
import { AppError, errors } from '../lib/errors.js';
import type { NewResource, Page, ResourcePatch } from '../repositories/types.js';
import type { AuditService } from './audit.service.js';

export interface ResourceListInput {
  search?: string;
  categoryId?: string;
  minCapacity?: number;
  availableFrom?: string;
  availableTo?: string;
  includeInactive?: boolean;
  page: number;
  pageSize: number;
}

export interface ResourceSummary {
  id: string;
  name: string;
  category: { id: string; name: string };
  location: string;
  capacity: number;
  approvalMode: Resource['approvalMode'];
  isActive: boolean;
  imageUrl: string | null;
}

export const MAX_AVAILABILITY_RANGE_DAYS = 31;

export class ResourcesService {
  constructor(
    private readonly deps: AppDeps,
    private readonly audit: AuditService,
  ) {}

  private imageView(image: ResourceImage) {
    return { id: image.id, position: image.position, url: this.deps.storage.publicUrl(image.storagePath) };
  }

  private async canManage(user: Profile | undefined, resourceId: string): Promise<boolean> {
    if (!user) return false;
    if (user.role === 'admin') return canManageResource(user, false);
    if (user.role !== 'manager') return false;
    return canManageResource(user, await this.deps.repo.isManager(resourceId, user.id));
  }

  /** FR-08 .. FR-11: list, search, filter (including availability), sort by name. */
  async list(input: ResourceListInput, viewer?: Profile): Promise<Page<ResourceSummary>> {
    const { repo } = this.deps;
    const includeInactive = !!input.includeInactive && viewer?.role === 'admin' && viewer.accountStatus === 'active';
    const filter = {
      search: input.search,
      categoryId: input.categoryId,
      minCapacity: input.minCapacity,
      includeInactive,
    };

    let page: Page<Resource>;
    if (input.availableFrom && input.availableTo) {
      // FR-10: availability filter. Evaluated with the same domain rules as
      // booking validation, then paginated in memory (catalogue is small).
      const all = await repo.listResources(filter, null);
      const ids = all.items.map((r) => r.id);
      const [hours, blackouts, busy] = await Promise.all([
        repo.listOpeningHours(ids),
        repo.listBlackouts(ids, { from: input.availableFrom, to: input.availableTo }),
        repo.listBusyPeriods(ids, input.availableFrom, input.availableTo),
      ]);
      const period = { start: new Date(input.availableFrom), end: new Date(input.availableTo) };
      const available = all.items.filter((r) =>
        isPeriodAvailable(
          period,
          hours.filter((h) => h.resourceId === r.id),
          blackouts.filter((b) => b.resourceId === r.id),
          busy.filter((b) => b.resourceId === r.id),
          this.deps.config.campusTimezone,
        ),
      );
      const start = (input.page - 1) * input.pageSize;
      page = {
        items: available.slice(start, start + input.pageSize),
        page: input.page,
        pageSize: input.pageSize,
        total: available.length,
      };
    } else {
      page = await repo.listResources(filter, { page: input.page, pageSize: input.pageSize });
    }

    const ids = page.items.map((r) => r.id);
    const [images, categories] = await Promise.all([repo.listImages(ids), repo.listCategories()]);
    const categoryName = new Map(categories.map((c) => [c.id, c.name]));
    return {
      ...page,
      items: page.items.map((r) => {
        const cover = images.find((i) => i.resourceId === r.id);
        return {
          id: r.id,
          name: r.name,
          category: { id: r.categoryId, name: categoryName.get(r.categoryId) ?? '' },
          location: r.location,
          capacity: r.capacity,
          approvalMode: r.approvalMode,
          isActive: r.isActive,
          imageUrl: cover ? this.deps.storage.publicUrl(cover.storagePath) : null,
        };
      }),
    };
  }

  /** Loads a resource visible to the viewer: inactive ones only for staff. */
  private async visible(id: string, viewer?: Profile): Promise<{ resource: Resource; canManage: boolean }> {
    const resource = await this.deps.repo.getResource(id);
    if (!resource) throw errors.notFound('Resource');
    const canManage = await this.canManage(viewer, id);
    if (!resource.isActive && !canManage) throw errors.notFound('Resource');
    return { resource, canManage };
  }

  /** FR-12: details with photos, opening hours and rules. */
  async get(id: string, viewer?: Profile) {
    const { resource, canManage } = await this.visible(id, viewer);
    const [category, images, hours, managers] = await Promise.all([
      this.deps.repo.getCategory(resource.categoryId),
      this.deps.repo.listImages([id]),
      this.deps.repo.listOpeningHours([id]),
      canManage ? this.deps.repo.listManagers(id) : Promise.resolve(null),
    ]);
    return {
      ...resource,
      category: category ?? { id: resource.categoryId, name: '' },
      images: images.map((i) => this.imageView(i)),
      openingHours: hours.map(({ weekday, opensAt, closesAt }) => ({ weekday, opensAt, closesAt })),
      timezone: this.deps.config.campusTimezone,
      canManage,
      ...(managers ? { managers } : {}),
    };
  }

  /** FR-14: admin creates a resource, optionally with opening hours. */
  async create(user: Profile, input: Omit<NewResource, 'createdBy'> & { openingHours?: OpeningWindow[] }) {
    const { openingHours, ...data } = input;
    if (openingHours) this.assertOpeningHours(openingHours);
    if (!(await this.deps.repo.getCategory(data.categoryId))) throw errors.validation('Unknown category');
    const resource = await this.deps.repo.createResource({ ...data, createdBy: user.id });
    if (openingHours?.length) await this.deps.repo.replaceOpeningHours(resource.id, openingHours);
    await this.audit.record({
      actorId: user.id,
      action: 'resource.created',
      targetType: 'resource',
      targetId: resource.id,
      reason: resource.name,
    });
    return this.get(resource.id, user);
  }

  /** FR-15: manager or admin updates details and rules. Only admins change isActive. */
  async update(user: Profile, id: string, patch: ResourcePatch) {
    const { resource } = await this.visible(id, user);
    if (patch.isActive !== undefined && user.role !== 'admin') {
      throw errors.forbidden('Only administrators can activate or deactivate resources');
    }
    const min = patch.minDurationMinutes ?? resource.minDurationMinutes;
    const max = patch.maxDurationMinutes ?? resource.maxDurationMinutes;
    if (max < min) throw errors.validation('Maximum duration must be at least the minimum duration');
    if (patch.categoryId && !(await this.deps.repo.getCategory(patch.categoryId))) {
      throw errors.validation('Unknown category');
    }
    const updated = await this.deps.repo.updateResource(id, patch);
    if (!updated) throw errors.notFound('Resource');
    if (patch.isActive !== undefined && patch.isActive !== resource.isActive) {
      await this.audit.record({
        actorId: user.id,
        action: patch.isActive ? 'resource.reactivated' : 'resource.deactivated',
        targetType: 'resource',
        targetId: id,
      });
    }
    return this.get(id, user);
  }

  /** FR-13: deactivated resources leave the catalogue; bookings stay visible to owners. */
  async deactivate(user: Profile, id: string) {
    const resource = await this.deps.repo.getResource(id);
    if (!resource) throw errors.notFound('Resource');
    if (resource.isActive) {
      await this.deps.repo.updateResource(id, { isActive: false });
      await this.audit.record({ actorId: user.id, action: 'resource.deactivated', targetType: 'resource', targetId: id });
    }
    return this.get(id, user);
  }

  /** FR-18: up to 3 JPEG/PNG/WebP photos of at most 5 MB, checked by content. */
  async addImage(user: Profile, id: string, file: { buffer: Buffer; size: number } | undefined) {
    await this.visible(id, user);
    if (!file) throw errors.validation('Attach a photo in the "image" field');
    const mime = detectImageMime(file.buffer);
    if (!mime) {
      throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Only JPEG, PNG and WebP images are accepted.');
    }
    const existing = await this.deps.repo.listImages([id]);
    const position = nextImagePosition(existing.map((i) => i.position));
    if (position === null) {
      throw new AppError(409, 'IMAGE_LIMIT_REACHED', `A resource can have at most ${MAX_IMAGES_PER_RESOURCE} photos.`);
    }
    const path = `${id}/${randomUUID()}.${IMAGE_EXTENSIONS[mime]}`;
    await this.deps.storage.upload(path, file.buffer, mime);
    try {
      const image = await this.deps.repo.addImage(id, path, position);
      return this.imageView(image);
    } catch (error) {
      await this.deps.storage.remove(path).catch(() => undefined);
      throw error;
    }
  }

  async removeImage(user: Profile, id: string, imageId: string) {
    await this.visible(id, user);
    const image = (await this.deps.repo.listImages([id])).find((i) => i.id === imageId);
    if (!image) throw errors.notFound('Photo');
    await this.deps.repo.deleteImage(imageId);
    await this.deps.storage.remove(image.storagePath).catch((error: unknown) => {
      this.deps.logger.warn('Photo file could not be removed from storage', {
        message: error instanceof Error ? error.message : String(error),
      });
    });
  }

  private assertOpeningHours(windows: OpeningWindow[]) {
    const problem = openingHoursProblem(windows);
    if (problem) throw errors.validation(problem);
  }

  /** FR-16: replace the weekly opening hours. */
  async replaceOpeningHours(user: Profile, id: string, windows: OpeningWindow[]) {
    await this.visible(id, user);
    this.assertOpeningHours(windows);
    await this.deps.repo.replaceOpeningHours(id, windows);
    return (await this.deps.repo.listOpeningHours([id])).map(({ weekday, opensAt, closesAt }) => ({
      weekday,
      opensAt,
      closesAt,
    }));
  }

  async listBlackouts(id: string, range: { from?: string; to?: string }, viewer?: Profile) {
    await this.visible(id, viewer);
    const blackouts = await this.deps.repo.listBlackouts([id], range);
    return blackouts.map(({ id: blackoutId, resourceId, startTime, endTime, reason }) => ({
      id: blackoutId,
      resourceId,
      startTime,
      endTime,
      reason,
    }));
  }

  /** FR-17: blackout; conflicts need explicit confirmation (?confirm=true). */
  async createBlackout(
    user: Profile,
    id: string,
    input: { startTime: string; endTime: string; reason: string },
    confirm: boolean,
  ) {
    await this.visible(id, user);
    const result = await this.deps.repo.createBlackout({ resourceId: id, ...input, createdBy: user.id }, confirm);
    if (result.status === 'conflict') {
      throw new AppError(
        409,
        'BLACKOUT_CONFLICT',
        `${result.conflicts.length} booking(s) overlap this period. Confirm to cancel them.`,
        result.conflicts,
      );
    }
    return result;
  }

  async deleteBlackout(user: Profile, id: string, blackoutId: string) {
    await this.visible(id, user);
    const blackout = await this.deps.repo.getBlackout(blackoutId);
    if (!blackout || blackout.resourceId !== id) throw errors.notFound('Blackout');
    await this.deps.repo.deleteBlackout(blackoutId);
    await this.audit.record({
      actorId: user.id,
      action: 'blackout.deleted',
      targetType: 'resource',
      targetId: id,
      reason: blackout.reason,
    });
  }

  /** FR-20: admin assigns a manager. Members are promoted to the manager role. */
  async assignManager(admin: Profile, id: string, userId: string) {
    const resource = await this.deps.repo.getResource(id);
    if (!resource) throw errors.notFound('Resource');
    const target = await this.deps.repo.getProfile(userId);
    if (!target) throw errors.notFound('User');
    if (target.accountStatus !== 'active') throw errors.validation('Suspended users cannot manage resources');
    if (target.role === 'member') {
      await this.deps.repo.setRole(userId, 'manager');
      await this.audit.record({
        actorId: admin.id,
        action: 'user.role_changed',
        targetType: 'user',
        targetId: userId,
        reason: 'member -> manager (assigned to a resource)',
      });
    }
    await this.deps.repo.addManager(id, userId);
    await this.audit.record({
      actorId: admin.id,
      action: 'manager.assigned',
      targetType: 'resource',
      targetId: id,
      reason: `${target.displayName} (${userId})`,
    });
    return this.deps.repo.listManagers(id);
  }

  async removeManager(admin: Profile, id: string, userId: string) {
    const removed = await this.deps.repo.removeManager(id, userId);
    if (!removed) throw errors.notFound('Manager assignment');
    await this.audit.record({
      actorId: admin.id,
      action: 'manager.removed',
      targetType: 'resource',
      targetId: id,
      reason: userId,
    });
    return this.deps.repo.listManagers(id);
  }

  /** FR-25, FR-30: open, busy and free periods, without identities. */
  async availability(id: string, from: Date, to: Date, viewer?: Profile) {
    await this.visible(id, viewer);
    const days = (to.getTime() - from.getTime()) / 86_400_000;
    if (days <= 0 || days > MAX_AVAILABILITY_RANGE_DAYS) {
      throw errors.validation(`"to" must be after "from" and at most ${MAX_AVAILABILITY_RANGE_DAYS} days later`);
    }
    const [hours, blackouts, busy] = await Promise.all([
      this.deps.repo.listOpeningHours([id]),
      this.deps.repo.listBlackouts([id], { from: from.toISOString(), to: to.toISOString() }),
      this.deps.repo.listBusyPeriods([id], from.toISOString(), to.toISOString()),
    ]);
    return {
      resourceId: id,
      ...computeAvailability({
        from,
        to,
        windows: hours,
        blackouts,
        busy: busy.map(({ startTime, endTime }) => ({ startTime, endTime })),
        timeZone: this.deps.config.campusTimezone,
      }),
    };
  }
}
