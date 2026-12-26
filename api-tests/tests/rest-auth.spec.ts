import { test, expect, ADMIN_USERNAME, ADMIN_PASSWORD } from '../fixtures/apiClient';

test.describe('REST API - Authentication', () => {
  test('a valid admin login returns 200 with a real token', async ({ request }) => {
    const res = await request.post('/api/request-token', {
      data: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.valid).toBe(true);
    expect(typeof body.token).toBe('string');
    expect(body.token.length).toBeGreaterThan(0);
  });

  test('a wrong password returns 401, not a silent 200 with valid:false', async ({ request }) => {
    const res = await request.post('/api/request-token', {
      data: { username: ADMIN_USERNAME, password: 'definitely-wrong' },
    });
    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.valid).toBe(false);
    expect(body.token).toBeNull();
  });

  test('a v1 API call with no Authorization header is rejected with 403', async ({ request }) => {
    const res = await request.get('/api/v1/workspaces');
    expect(res.status()).toBe(403);
  });

  test('a v1 API call with an invalid API key is rejected with 403 and a real error message', async ({ request }) => {
    const res = await request.get('/api/v1/workspaces', {
      headers: { Authorization: 'Bearer totally-invalid-key' },
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('No valid api key found.');
  });
});
