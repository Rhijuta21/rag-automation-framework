import { test, expect, createWorkspace, deleteWorkspaceByApiKey, randomWorkspaceName } from '../fixtures/apiClient';

test.describe('REST API - Workspaces', () => {
  test('creating a workspace with a missing name is rejected with 400', async ({ adminApi }) => {
    const res = await adminApi.post('/api/v1/workspace/new', { data: {} });
    expect(res.status()).toBe(400);
  });

  test('a created workspace is immediately listed and independently fetchable by slug', async ({ adminApi }) => {
    const workspace = await createWorkspace(adminApi, randomWorkspaceName());

    try {
      const listRes = await adminApi.get('/api/v1/workspaces');
      const listBody = await listRes.json();
      expect(listBody.workspaces.some((w: { slug: string }) => w.slug === workspace.slug)).toBe(true);

      const getRes = await adminApi.get(`/api/v1/workspace/${workspace.slug}`);
      expect(getRes.ok()).toBe(true);
      const getBody = await getRes.json();
      expect(getBody.workspace[0].slug).toBe(workspace.slug);
    } finally {
      await deleteWorkspaceByApiKey(adminApi, workspace.slug);
    }
  });

  test('deleting a workspace makes it genuinely unreachable afterward, not just absent from the list', async ({ adminApi }) => {
    const workspace = await createWorkspace(adminApi, randomWorkspaceName());
    await deleteWorkspaceByApiKey(adminApi, workspace.slug);

    // Confirmed live: a workspace slug that doesn't exist returns a real
    // 404 with {"error":"Workspace does not exist."}, not a 200 with an
    // empty array -- a genuinely different response shape than a slug that
    // exists but has no documents.
    const res = await adminApi.get(`/api/v1/workspace/${workspace.slug}`);
    expect(res.status()).toBe(404);
    const body = await res.json();
    expect(body.error).toBe('Workspace does not exist.');
  });

  test('chatting against a non-existent workspace slug returns 404, not a generic 500', async ({ adminApi }) => {
    const res = await adminApi.post('/api/v1/workspace/this-workspace-does-not-exist/chat', {
      data: { message: 'hello', mode: 'chat' },
    });
    expect(res.status()).toBe(404);
  });
});
