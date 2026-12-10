// Test harness: the real Express app with an in-memory repository, a fake
// token verifier, a fake storage and a controllable clock.
import request from 'supertest';
import type { AppConfig } from '../../config/env.js';
import { createApp } from '../../app.js';
import { silentLogger } from '../../deps.js';
import type { Profile, Resource } from '../../domain/types.js';
import type { AuthGateway, StorageGateway } from '../../lib/supabase.js';
import { MemoryRepository } from '../../repositories/memory.repository.js';

export const TZ = 'Asia/Tokyo';
/** Monday 14 December 2026, 09:00 in Tokyo. */
export const NOW = '2026-12-14T00:00:00.000Z';
/** Tuesday 15 December 2026, 14:00-15:30 in Tokyo. */
export const SLOT = { startTime: '2026-12-15T05:00:00.000Z', endTime: '2026-12-15T06:30:00.000Z' };

export const config: AppConfig = {
  nodeEnv: 'test',
  port: 0,
  supabaseUrl: 'http://localhost',
  supabaseAnonKey: 'test-anon-key-xxxxxxxxxxxx',
  supabaseServiceRoleKey: 'test-service-key-xxxxxxxxx',
  frontendOrigins: ['http://localhost:5173'],
  campusTimezone: TZ,
  maxActiveBookingsPerUser: 5,
  checkinGraceMinutes: 15,
};

export class FakeStorage implements StorageGateway {
  files = new Map<string, { bytes: Buffer; contentType: string }>();
  async upload(path: string, bytes: Buffer, contentType: string) {
    this.files.set(path, { bytes, contentType });
  }
  async remove(path: string) {
    this.files.delete(path);
  }
  publicUrl(path: string) {
    return `https://storage.test/resource-images/${path}`;
  }
}

export function setup() {
  let now = new Date(NOW);
  const clock = () => new Date(now);
  const repo = new MemoryRepository(clock);
  const storage = new FakeStorage();
  const auth: AuthGateway = {
    async verifyAccessToken(token: string) {
      const id = token.startsWith('token-') ? token.slice('token-'.length) : null;
      return id && repo.profiles.has(id) ? { id, email: repo.profiles.get(id)?.email ?? null } : null;
    },
  };
  const app = createApp({ config, repo, auth, storage, clock, logger: silentLogger, disableRateLimit: true });

  const category = { id: '10000000-0000-4000-8000-000000000001', name: 'Study rooms' };
  repo.categories.set(category.id, category);

  const users = {
    admin: repo.seedProfile({ displayName: 'Ada Admin', role: 'admin', email: 'admin@campus.test' }),
    manager: repo.seedProfile({ displayName: 'Max Manager', role: 'manager', email: 'manager@campus.test' }),
    alice: repo.seedProfile({ displayName: 'Alice Member', email: 'alice@campus.test' }),
    bob: repo.seedProfile({ displayName: 'Bob Member', email: 'bob@campus.test' }),
  };

  function addResource(overrides: Partial<Resource> = {}): Resource {
    const id = overrides.id ?? crypto.randomUUID();
    const resource: Resource = {
      id,
      categoryId: category.id,
      name: 'Study Room A-101',
      description: 'Quiet room',
      location: 'Library',
      capacity: 6,
      approvalMode: 'auto',
      slotMinutes: 30,
      minDurationMinutes: 30,
      maxDurationMinutes: 180,
      maxAdvanceDays: 14,
      isActive: true,
      createdBy: users.admin.id,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
    repo.resources.set(id, resource);
    for (const weekday of [1, 2, 3, 4, 5]) {
      repo.openingHours.push({ resourceId: id, weekday, opensAt: '08:00', closesAt: '20:00' });
    }
    return resource;
  }

  const room = addResource();
  const printer = addResource({ name: '3D Printer', approvalMode: 'manual', capacity: 1, slotMinutes: 60, minDurationMinutes: 60 });
  repo.managers.push({ resourceId: printer.id, userId: users.manager.id });

  const as = (user: Profile) => `Bearer token-${user.id}`;

  return {
    app,
    repo,
    storage,
    users,
    room,
    printer,
    category,
    addResource,
    as,
    api: () => request(app),
    setNow: (iso: string) => {
      now = new Date(iso);
    },
  };
}

export type Harness = ReturnType<typeof setup>;

/** Creates a booking through the API and returns its body. */
export async function book(
  h: Harness,
  user: Profile,
  resource: Resource,
  slot: { startTime: string; endTime: string } = SLOT,
  extra: Record<string, unknown> = {},
) {
  const res = await h
    .api()
    .post('/api/v1/bookings')
    .set('Authorization', h.as(user))
    .send({ resourceId: resource.id, purpose: 'Group project meeting', attendees: 1, ...slot, ...extra });
  return res;
}

/** Smallest valid PNG (1x1 pixel). */
export const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
