// No real credential defaults are committed here -- CI gets every value
// from setup-anythingllm's composite action (which exports what
// provision-anythingllm.mjs actually set up that run into $GITHUB_ENV);
// local dev gets them the same way by exporting the same env vars after
// running `node docker/provision-anythingllm.mjs` once (see README).
export const config = {
  baseUrl: process.env.ANYTHINGLLM_BASE_URL ?? 'http://localhost:3001',
  adminUsername: process.env.ANYTHINGLLM_ADMIN_USER ?? 'admin',
  adminPassword: process.env.ANYTHINGLLM_ADMIN_PASSWORD ?? '',
  adminApiKey: process.env.ANYTHINGLLM_ADMIN_API_KEY ?? '',
  fixtureWorkspaceSlug: 'qa-fixture-workspace',
};
