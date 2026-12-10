// Critical user journeys (spec section 11.3).
import { expect, test } from '@playwright/test';
import { loadState, newPassword, prepareBooking, signIn } from '../fixtures';

const state = loadState();

test('guest browses, searches, filters and opens a resource', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Browse resources →' }).click();
  await expect(page.getByRole('heading', { name: 'Find a resource' })).toBeVisible();

  await page.getByLabel('Search', { exact: true }).fill(state.tag);
  await page.getByLabel('Category').selectOption({ label: state.categoryName });
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('2 resources')).toBeVisible();

  await page.getByRole('link', { name: new RegExp(state.autoResource.name) }).click();
  await expect(page.getByRole('heading', { level: 1, name: state.autoResource.name })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in to book' })).toBeVisible();
});

test('member registers, books an auto resource, sees it and cancels it', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Display name').fill('New Member');
  await page.getByLabel('Email').fill(`${state.tag}-newcomer${test.info().retry}@example.com`);
  const password = newPassword();
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/resources$/);

  await prepareBooking(page, state.autoResource.id, test.info().retry ? '16:00' : '14:00', 'E2E study session');
  await page.getByRole('button', { name: 'Book now' }).click();
  await expect(page).toHaveURL(/\/bookings\/[0-9a-f-]{36}$/);
  await expect(page.getByText('Confirmed', { exact: true })).toBeVisible();

  await page.goto('/bookings');
  const ticket = page.getByRole('listitem').filter({ hasText: 'E2E study session' });
  await expect(ticket).toBeVisible();
  await ticket.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel booking' }).click();
  await expect(page.getByText('Booking cancelled')).toBeVisible();
  await expect(ticket).toHaveCount(0);
});

test('member books a manual resource, manager approves, member is notified live', async ({ browser }) => {
  const memberContext = await browser.newContext();
  const managerContext = await browser.newContext();
  const member = await memberContext.newPage();
  const manager = await managerContext.newPage();

  await signIn(member, state.users.alice);
  await prepareBooking(member, state.manualResource.id, test.info().retry ? '12:00' : '10:00', 'E2E approval flow');
  await member.getByRole('button', { name: 'Request booking' }).click();
  await expect(member.getByText('Pending', { exact: true })).toBeVisible();
  await member.goto('/dashboard');

  await signIn(manager, state.users.manager);
  await manager.goto('/manage');
  const request = manager.getByRole('listitem').filter({ hasText: 'E2E approval flow' });
  await request.getByRole('button', { name: 'Approve' }).click();
  await expect(manager.getByText('Booking approved')).toBeVisible();

  // Supabase Realtime pushes the notification to the member's open page.
  await expect(member.getByText('Booking approved').first()).toBeVisible({ timeout: 30_000 });

  await memberContext.close();
  await managerContext.close();
});

test('two browsers book the same slot: only one succeeds', async ({ browser }) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [first, second] = await Promise.all(contexts.map((c) => c.newPage()));
  await signIn(first!, state.users.bob);
  await signIn(second!, state.users.carol);
  await prepareBooking(first!, state.autoResource.id, test.info().retry ? '13:00' : '11:00', 'E2E race one');
  await prepareBooking(second!, state.autoResource.id, test.info().retry ? '13:00' : '11:00', 'E2E race two');

  await Promise.all([
    first!.getByRole('button', { name: 'Book now' }).click(),
    second!.getByRole('button', { name: 'Book now' }).click(),
  ]);

  const outcome = async (page: typeof first) => {
    const success = page!.waitForURL(/\/bookings\/[0-9a-f-]{36}$/).then(() => 'booked' as const);
    const conflict = page!.getByText('Someone just booked part of this period').waitFor().then(() => 'conflict' as const);
    return Promise.race([success, conflict]);
  };
  const results = await Promise.all([outcome(first), outcome(second)]);
  expect(results.sort()).toEqual(['booked', 'conflict']);

  await Promise.all(contexts.map((c) => c.close()));
});

test('administrator creates a resource, assigns a manager and suspends a user', async ({ page }) => {
  await signIn(page, state.users.admin);
  await page.goto('/admin/resources');
  await page.getByRole('button', { name: '+ New resource' }).click();
  await page.getByLabel('Name', { exact: true }).fill(`Admin Room ${state.tag}`);
  await page.getByLabel('Category', { exact: true }).selectOption({ label: state.categoryName });
  await page.getByLabel('Location', { exact: true }).fill('Admin building');
  await page.getByLabel('Capacity (people)').fill('8');
  await page.getByRole('button', { name: 'Create resource' }).click();
  await expect(page).toHaveURL(/\/manage\/resources\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: `Admin Room ${state.tag}` })).toBeVisible();

  await page.getByRole('tab', { name: 'Managers' }).click();
  await page.getByLabel('Search users').fill(state.users.manager.email);
  await page.getByRole('listitem').filter({ hasText: state.users.manager.email }).getByRole('button', { name: 'Assign' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: state.users.manager.displayName }).getByRole('button', { name: 'Remove' })).toBeVisible();

  await page.goto('/admin/users');
  await page.getByLabel('Search', { exact: true }).fill(state.users.carol.email);
  const row = page.getByRole('row').filter({ hasText: state.users.carol.email });
  await row.getByRole('button', { name: 'Suspend' }).click();
  await page.getByRole('dialog').getByLabel('Reason').fill('E2E suspension test');
  await page.getByRole('dialog').getByRole('button', { name: 'Suspend' }).click();
  await expect(page.getByText('Account suspended')).toBeVisible();
  await expect(row.getByText('Suspended')).toBeVisible();
});
