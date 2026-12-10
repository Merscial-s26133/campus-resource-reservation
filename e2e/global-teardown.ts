// Removes everything global setup and the tests created (matched by the tag).
import { loadState, serviceClient } from './fixtures';

export default async function globalTeardown() {
  let state;
  try {
    state = loadState();
  } catch {
    return;
  }
  const db = serviceClient();
  const { tag } = state;

  // Accounts: the five seeded ones plus any registered through the UI.
  const ids = new Set(Object.values(state.users).map((u) => u.id));
  for (let page = 1; page <= 20; page++) {
    const { data } = await db.auth.admin.listUsers({ page, perPage: 200 });
    for (const u of data?.users ?? []) if (u.email?.startsWith(`${tag}-`)) ids.add(u.id);
    if (!data || data.users.length < 200) break;
  }

  const resources = await db.from('resources').select('id').ilike('name', `%${tag}%`);
  const resourceIds = (resources.data ?? []).map((r: { id: string }) => r.id);
  const userIds = [...ids];

  if (resourceIds.length) await db.from('bookings').delete().in('resource_id', resourceIds);
  if (userIds.length) {
    await db.from('bookings').delete().in('user_id', userIds);
    await db.from('audit_log').delete().in('actor_id', userIds);
  }
  if (resourceIds.length) await db.from('resources').delete().in('id', resourceIds);
  await db.from('categories').delete().eq('id', state.categoryId);
  for (const id of userIds) await db.auth.admin.deleteUser(id);
}
