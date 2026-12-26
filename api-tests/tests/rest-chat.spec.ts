import { test, expect, FIXTURE_WORKSPACE_SLUG } from '../fixtures/apiClient';

/**
 * Uses the pre-embedded fixture workspace (provisioned by
 * docker/provision-anythingllm.mjs) rather than creating a new workspace
 * per test -- these assertions are about the REST contract's shape
 * (status codes, response fields), not about embedding a fresh document,
 * which the dedicated rest-documents.spec.ts and workflow specs already
 * cover.
 */
test.describe('REST API - Chat', () => {
  test('a grounded question returns a real answer with a citation referencing the correct fixture document', async ({ adminApi }) => {
    const res = await adminApi.post(`/api/v1/workspace/${FIXTURE_WORKSPACE_SLUG}/chat`, {
      data: { message: 'How much weight can the ZR-9000 lift?', mode: 'chat' },
    });
    expect(res.ok()).toBe(true);
    const body = await res.json();
    expect(body.type).toBe('textResponse');
    expect(body.textResponse).toContain('2,000');
    expect(body.sources.map((s: { title: string }) => s.title)).toContain('zenith-robotics.txt');
  });

  test('an empty message is rejected rather than silently sent to the model', async ({ adminApi }) => {
    const res = await adminApi.post(`/api/v1/workspace/${FIXTURE_WORKSPACE_SLUG}/chat`, {
      data: { message: '', mode: 'chat' },
    });
    expect(res.status()).toBe(400);
  });
});
