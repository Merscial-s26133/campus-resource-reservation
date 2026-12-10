import { describe, expect, it } from 'vitest';
import { detectImageMime, nextImagePosition } from '../../domain/images.js';
import {
  actorFor,
  canManageResource,
  canViewBooking,
  isAdmin,
  staffActorFor,
  type Viewer,
} from '../../domain/permissions.js';

const member: Viewer = { id: 'm', role: 'member', accountStatus: 'active' };
const manager: Viewer = { id: 'r', role: 'manager', accountStatus: 'active' };
const admin: Viewer = { id: 'a', role: 'admin', accountStatus: 'active' };
const suspendedAdmin: Viewer = { id: 's', role: 'admin', accountStatus: 'suspended' };

describe('FR-06 permission helpers', () => {
  it('identifies active admins only', () => {
    expect(isAdmin(admin)).toBe(true);
    expect(isAdmin(suspendedAdmin)).toBe(false);
    expect(isAdmin(member)).toBe(false);
    expect(isAdmin(null)).toBe(false);
  });

  it('managers manage only assigned resources; admins manage all', () => {
    expect(canManageResource(manager, true)).toBe(true);
    expect(canManageResource(manager, false)).toBe(false);
    expect(canManageResource(admin, false)).toBe(true);
    expect(canManageResource(member, true)).toBe(false);
    expect(canManageResource(suspendedAdmin, true)).toBe(false);
  });
});

describe('FR-29 booking ownership', () => {
  const booking = { userId: 'm' };
  const other = { userId: 'someone-else' };

  it('owner, assigned manager and admin can view', () => {
    expect(canViewBooking(member, booking, false)).toBe(true);
    expect(canViewBooking(manager, other, true)).toBe(true);
    expect(canViewBooking(admin, other, false)).toBe(true);
  });

  it('other members and unassigned managers cannot view', () => {
    expect(canViewBooking(member, other, false)).toBe(false);
    expect(canViewBooking(manager, other, false)).toBe(false);
  });

  it('owners act as owners even when they are staff', () => {
    expect(actorFor(admin, { userId: 'a' }, false)).toBe('owner');
    expect(actorFor(admin, other, false)).toBe('admin');
    expect(actorFor(manager, other, true)).toBe('manager');
    expect(actorFor(member, other, false)).toBeNull();
  });

  it('only staff can decide on requests', () => {
    expect(staffActorFor(member, true)).toBeNull();
    expect(staffActorFor(manager, false)).toBeNull();
    expect(staffActorFor(manager, true)).toBe('manager');
    expect(staffActorFor(admin, false)).toBe('admin');
  });
});

describe('FR-18 image checks', () => {
  it('detects JPEG, PNG and WebP by signature', () => {
    expect(detectImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(detectImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(detectImageMime(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
  });

  it('rejects other content even with an image extension', () => {
    expect(detectImageMime(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(detectImageMime(new TextEncoder().encode('GIF89a'))).toBeNull();
    expect(detectImageMime(new Uint8Array([]))).toBeNull();
  });

  it('allows at most 3 photos per resource', () => {
    expect(nextImagePosition([])).toBe(0);
    expect(nextImagePosition([0, 2])).toBe(1);
    expect(nextImagePosition([0, 1, 2])).toBeNull();
  });
});
