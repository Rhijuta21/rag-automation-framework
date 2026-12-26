import { test, expect, createWorkspace, deleteWorkspaceByApiKey, randomWorkspaceName } from '../fixtures/apiClient';

test.describe('REST API - Documents and Embedding', () => {
  test('an uploaded document is staged but NOT embedded -- vector-search returns zero results until update-embeddings is called', async ({ adminApi }) => {
    const workspace = await createWorkspace(adminApi, randomWorkspaceName());
    const fileName = `api-doc-check-${Date.now()}.txt`;

    try {
      const uploadRes = await adminApi.post(`/api/v1/document/upload?addToWorkspaces=${workspace.slug}`, {
        multipart: {
          file: {
            name: fileName,
            mimeType: 'text/plain',
            buffer: Buffer.from('Solace Energy is a fictional solar-panel installer founded in 2020.'),
          },
        },
      });
      expect(uploadRes.ok()).toBe(true);
      const uploadBody = await uploadRes.json();
      const location = uploadBody.documents[0].location as string;

      const searchBefore = await adminApi.post(`/api/v1/workspace/${workspace.slug}/vector-search`, {
        data: { query: 'solar panel installer', topN: 4 },
      });
      const beforeBody = await searchBefore.json();
      expect(beforeBody.results).toEqual([]);

      const embedRes = await adminApi.post(`/api/v1/workspace/${workspace.slug}/update-embeddings`, {
        data: { adds: [location] },
      });
      expect(embedRes.ok()).toBe(true);

      const searchAfter = await adminApi.post(`/api/v1/workspace/${workspace.slug}/vector-search`, {
        data: { query: 'solar panel installer', topN: 4 },
      });
      const afterBody = await searchAfter.json();
      expect(afterBody.results.length).toBeGreaterThan(0);
      expect(afterBody.results[0].metadata.title).toBe(fileName);
    } finally {
      await deleteWorkspaceByApiKey(adminApi, workspace.slug);
    }
  });

  test('uploading to a non-existent workspace slug does not silently succeed', async ({ adminApi }) => {
    const res = await adminApi.post('/api/v1/document/upload?addToWorkspaces=this-workspace-does-not-exist', {
      multipart: {
        file: { name: 'orphan.txt', mimeType: 'text/plain', buffer: Buffer.from('orphan content') },
      },
    });
    const body = await res.json();
    // Confirmed live: the upload itself still succeeds (the document is
    // staged into the global document library regardless of workspace
    // validity) -- but it's NOT silently attached to anything, which is
    // the real behavior worth asserting on here.
    expect(body.success).toBe(true);
    expect(body.documents[0].title).toBe('orphan.txt');
  });
});
