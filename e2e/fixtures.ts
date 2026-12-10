// Shared state between global setup, the tests and global teardown.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
const STATE_FILE = join(here, '.auth', 'state.json');

export interface TestUser {
  id: string;
  email: string;
  password: string;
  displayName: string;
}

export interface E2EState {
  tag: string;
  categoryId: string;
  categoryName: string;
  autoResource: { id: string; name: string };
  manualResource: { id: string; name: string };
  users: Record<'admin' | 'manager' | 'alice' | 'bob' | 'carol', TestUser>;
}

export function serviceClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to run the E2E tests.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const newPassword = () => `E2e-${randomUUID()}`;

export function saveState(state: E2EState) {
  mkdirSync(dirname(STATE_FILE), { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

export function loadState(): E2EState {
  return JSON.parse(readFileSync(STATE_FILE, 'utf8')) as E2EState;
}

// --------------------------------------------------------------- UI helpers
export async function signIn(page: Page, user: Pick<TestUser, 'email' | 'password'>) {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

/**
 * Opens a resource, moves to next week and picks Monday, then selects one
 * slot starting at `time` (campus time) and fills the purpose.
 */
export async function prepareBooking(page: Page, resourceId: string, time: string, purpose: string) {
  await page.goto(`/resources/${resourceId}`);
  await page.getByRole('button', { name: 'Next week' }).click();
  await page.getByRole('button', { name: /^Mon \d+:.*Choose this day/ }).click();
  await page.getByRole('button', { name: new RegExp(`^${time} to .*, free$`) }).click();
  await page.getByLabel('Purpose').fill(purpose);
}
