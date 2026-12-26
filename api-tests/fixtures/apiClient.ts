import { test as base, APIRequestContext, expect } from '@playwright/test';

// Set by setup-anythingllm's composite action in CI, or by exporting the
// value provision-anythingllm.mjs prints for a local instance.
export const ADMIN_API_KEY = process.env.ANYTHINGLLM_ADMIN_API_KEY ?? '';
export const ADMIN_USERNAME = process.env.ANYTHINGLLM_ADMIN_USER ?? 'admin';
export const ADMIN_PASSWORD = process.env.ANYTHINGLLM_ADMIN_PASSWORD ?? '';
export const FIXTURE_WORKSPACE_SLUG = 'qa-fixture-workspace';

type Fixtures = {
  /** A fresh API context authenticated as the server admin (via the static API key). */
  adminApi: APIRequestContext;
};

export const test = base.extend<Fixtures>({
  adminApi: async ({ playwright, baseURL }, use) => {
    const context = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { Authorization: `Bearer ${ADMIN_API_KEY}` },
    });
    await use(context);
    await context.dispose();
  },
});

export { expect };

let counter = 0;

export function randomUsername(): string {
  counter += 1;
  return `qa_api_user_${Date.now()}_${counter}`;
}

export function randomWorkspaceName(): string {
  counter += 1;
  return `QA API Workspace ${Date.now()}_${counter}`;
}

export async function createUser(
  adminApi: APIRequestContext,
  username: string,
  password: string,
  role: 'admin' | 'manager' | 'default' = 'default',
): Promise<number> {
  const res = await adminApi.post('/api/v1/admin/users/new', { data: { username, password, role } });
  if (!res.ok()) throw new Error(`POST /api/v1/admin/users/new failed: ${res.status()}`);
  const body = await res.json();
  return body.user.id as number;
}

export async function deleteUser(adminApi: APIRequestContext, userId: number): Promise<void> {
  await adminApi.delete(`/api/v1/admin/users/${userId}`);
}

export async function createWorkspace(adminApi: APIRequestContext, name: string) {
  const res = await adminApi.post('/api/v1/workspace/new', { data: { name } });
  if (!res.ok()) throw new Error(`POST /api/v1/workspace/new failed: ${res.status()}`);
  const body = await res.json();
  return body.workspace as { id: number; slug: string; name: string };
}

export async function deleteWorkspaceByApiKey(adminApi: APIRequestContext, workspaceSlug: string): Promise<void> {
  await adminApi.delete(`/api/v1/workspace/${workspaceSlug}`);
}
