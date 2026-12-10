// Categories (FR-19).
import type { AppDeps } from '../deps.js';
import type { Profile } from '../domain/types.js';
import { AppError, PG, errors, isDbError } from '../lib/errors.js';
import type { AuditService } from './audit.service.js';

const exists = () => new AppError(409, 'CATEGORY_EXISTS', 'A category with this name already exists.');

export class CategoriesService {
  constructor(
    private readonly deps: AppDeps,
    private readonly audit: AuditService,
  ) {}

  list() {
    return this.deps.repo.listCategories();
  }

  async create(user: Profile, name: string) {
    try {
      const category = await this.deps.repo.createCategory(name);
      await this.audit.record({ actorId: user.id, action: 'category.created', targetType: 'category', targetId: category.id, reason: name });
      return category;
    } catch (error) {
      if (isDbError(error, PG.UNIQUE_VIOLATION)) throw exists();
      throw error;
    }
  }

  async rename(user: Profile, id: string, name: string) {
    try {
      const category = await this.deps.repo.renameCategory(id, name);
      if (!category) throw errors.notFound('Category');
      await this.audit.record({ actorId: user.id, action: 'category.renamed', targetType: 'category', targetId: id, reason: name });
      return category;
    } catch (error) {
      if (isDbError(error, PG.UNIQUE_VIOLATION)) throw exists();
      throw error;
    }
  }

  /** A category with resources cannot be deleted (409 CATEGORY_IN_USE). */
  async remove(user: Profile, id: string) {
    const category = await this.deps.repo.getCategory(id);
    if (!category) throw errors.notFound('Category');
    try {
      await this.deps.repo.deleteCategory(id);
    } catch (error) {
      if (isDbError(error, PG.FOREIGN_KEY_VIOLATION)) {
        throw new AppError(409, 'CATEGORY_IN_USE', 'This category still has resources.');
      }
      throw error;
    }
    await this.audit.record({ actorId: user.id, action: 'category.deleted', targetType: 'category', targetId: id, reason: category.name });
  }
}
