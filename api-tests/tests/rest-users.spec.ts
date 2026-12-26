import { test, expect, createUser, deleteUser, randomUsername } from '../fixtures/apiClient';

test.describe('REST API - User Management', () => {
  test('creating a user via the v1 API returns the real persisted role', async ({ adminApi }) => {
    const username = randomUsername();
    const userId = await createUser(adminApi, username, 'QaUser123!', 'manager');

    try {
      const res = await adminApi.get('/api/v1/admin/users');
      expect(res.ok()).toBe(true);
      const body = await res.json();
      const created = body.users.find((u: { id: number }) => u.id === userId);
      expect(created).toBeDefined();
      expect(created.role).toBe('manager');
    } finally {
      await deleteUser(adminApi, userId);
    }
  });

  test('a deleted user can no longer authenticate', async ({ adminApi, request }) => {
    const username = randomUsername();
    const password = 'QaUser123!';
    const userId = await createUser(adminApi, username, password, 'default');

    await deleteUser(adminApi, userId);

    const res = await request.post('/api/request-token', { data: { username, password } });
    expect(res.status()).toBe(401);
  });

  test('creating a user with a duplicate username fails with a real error, not a silent success', async ({ adminApi }) => {
    const username = randomUsername();
    const userId = await createUser(adminApi, username, 'QaUser123!', 'default');

    try {
      const res = await adminApi.post('/api/v1/admin/users/new', {
        data: { username, password: 'QaUser456!', role: 'default' },
      });
      const body = await res.json();
      expect(body.user).toBeNull();
      expect(body.error).toBeTruthy();
    } finally {
      await deleteUser(adminApi, userId);
    }
  });
});
