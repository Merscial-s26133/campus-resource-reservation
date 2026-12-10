// Creates isolated test data: five accounts (admin, manager, three members),
// a category, an auto resource and a manual resource managed by the manager.
// Every name carries a unique tag so teardown removes exactly this data.
import { newPassword, saveState, serviceClient, type E2EState, type TestUser } from './fixtures';

export default async function globalSetup() {
  const db = serviceClient();
  const tag = `e2e-${Date.now().toString(36)}`;

  const users = {} as E2EState['users'];
  for (const key of ['admin', 'manager', 'alice', 'bob', 'carol'] as const) {
    const email = `${tag}-${key}@example.com`;
    const password = newPassword();
    const displayName = `${key[0]!.toUpperCase()}${key.slice(1)} ${tag.slice(-4)}`;
    const { data, error } = await db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: displayName },
    });
    if (error || !data.user) throw error ?? new Error(`Could not create ${key}`);
    users[key] = { id: data.user.id, email, password, displayName } satisfies TestUser;
  }
  await db.from('profiles').update({ role: 'admin' }).eq('id', users.admin.id).throwOnError();
  await db.from('profiles').update({ role: 'manager' }).eq('id', users.manager.id).throwOnError();

  const categoryName = `E2E ${tag}`;
  const category = await db.from('categories').insert({ name: categoryName }).select('id').single().throwOnError();
  const categoryId = (category.data as { id: string }).id;

  const base = {
    category_id: categoryId,
    description: 'Created by the end-to-end tests.',
    location: 'Test building',
    capacity: 4,
    slot_minutes: 60,
    min_duration_minutes: 60,
    max_duration_minutes: 180,
    max_advance_days: 30,
    created_by: users.admin.id,
  };
  const created = await db
    .from('resources')
    .insert([
      { ...base, name: `Auto Room ${tag}`, approval_mode: 'auto' },
      { ...base, name: `Manual Lab ${tag}`, approval_mode: 'manual' },
    ])
    .select('id, name, approval_mode')
    .throwOnError();
  const rows = created.data as { id: string; name: string; approval_mode: string }[];
  const autoResource = rows.find((r) => r.approval_mode === 'auto')!;
  const manualResource = rows.find((r) => r.approval_mode === 'manual')!;

  // Open 08:00-20:00 every day so the tests never depend on the weekday.
  const hours = rows.flatMap((r) =>
    [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ resource_id: r.id, weekday, opens_at: '08:00', closes_at: '20:00' })),
  );
  await db.from('opening_hours').insert(hours).throwOnError();
  await db.from('resource_managers').insert({ resource_id: manualResource.id, user_id: users.manager.id }).throwOnError();

  saveState({
    tag,
    categoryId,
    categoryName,
    autoResource: { id: autoResource.id, name: autoResource.name },
    manualResource: { id: manualResource.id, name: manualResource.name },
    users,
  });
}
