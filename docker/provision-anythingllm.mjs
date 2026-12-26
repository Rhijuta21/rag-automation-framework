#!/usr/bin/env node
/**
 * One-shot provisioning for a freshly-booted AnythingLLM container:
 * enables multi-user mode (creating the admin account), issues a static
 * admin API key, configures the built-in Lemonade LLM engine with a real
 * downloaded model, and creates a fixture workspace with two fixture
 * documents every test in this suite depends on.
 *
 * Confirmed live: uploading a document via /v1/document/upload with
 * ?addToWorkspaces=<slug> only STAGES it -- it does NOT embed it into the
 * workspace's vector store. Vector search (and therefore chat citations)
 * silently returns "No embeddings found for this workspace" until a
 * separate POST /v1/workspace/:slug/update-embeddings call is made with
 * the document's own `location` field. This script makes that call
 * explicitly for both fixture documents.
 *
 * Idempotent: every step checks real server-reported state first (multi-
 * user mode, existing API keys, the configured LLM provider, the Lemonade
 * engine's own downloaded-models list, existing workspaces/documents)
 * before acting, so this is safe to re-run against an already-provisioned
 * instance.
 *
 * Usage: node docker/provision-anythingllm.mjs
 * Env vars: ANYTHINGLLM_BASE_URL (default http://localhost:3001),
 *           ANYTHINGLLM_CONTAINER_NAME (default rag-qa-anythingllm)
 */

import { execSync } from 'node:child_process';

const BASE_URL = process.env.ANYTHINGLLM_BASE_URL ?? 'http://localhost:3001';
const CONTAINER_NAME = process.env.ANYTHINGLLM_CONTAINER_NAME ?? 'rag-qa-anythingllm';
const ADMIN_USERNAME = 'admin';
const ADMIN_PASSWORD = 'QaAdmin123!';
const API_KEY_NAME = 'rag-automation-framework';
const LLM_MODEL = 'Qwen3-1.7B-GGUF';
const LEMONADE_INTERNAL_PORT = 13355;

const FIXTURE_WORKSPACE = 'qa-fixture-workspace';
const FIXTURES = [
  {
    file: 'zenith-robotics.txt',
    title: 'zenith-robotics.txt',
    content:
      'The QA Automation Portfolio Project\n\n' +
      'This document describes a fictional company called Zenith Robotics, ' +
      'founded in 2019. Zenith Robotics builds autonomous warehouse robots. ' +
      'Their flagship product is the ZR-9000 pallet mover, which can lift up ' +
      'to 2,000 kilograms and navigate using LIDAR mapping.',
  },
  {
    file: 'lumen-foods.txt',
    title: 'lumen-foods.txt',
    content:
      'Lumen Foods Annual Summary\n\n' +
      'Lumen Foods is a fictional plant-based food company founded in 2016. ' +
      'In their most recent fiscal year they reported revenue of 42 million ' +
      'dollars, an increase of 18 percent over the prior year, driven mainly ' +
      'by their oat-based yogurt line.',
  },
];

function log(message) {
  console.log(`[provision-anythingllm] ${message}`);
}

/**
 * The model download step blocks the whole Node process synchronously for
 * one to several minutes (execSync). Confirmed live: the very next fetch()
 * call afterwards can fail with a raw socket-level error (ECONNABORTED on
 * write) rather than a normal HTTP response -- consistent with a pooled
 * keep-alive connection going stale during that long blocking gap. A
 * retry (which forces a fresh connection) is the robust fix, not trying to
 * keep the connection warm through a call that blocks the event loop
 * entirely by design.
 */
async function fetchWithRetry(url, options, attempts = 3) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fetch(url, options);
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw lastError;
}

async function waitForHealth() {
  log('Waiting for AnythingLLM health endpoint...');
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/ping`);
      if (res.ok) {
        log('AnythingLLM is healthy.');
        return;
      }
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error('AnythingLLM never became healthy within 120s');
}

async function getSetupState() {
  const res = await fetchWithRetry(`${BASE_URL}/api/setup-complete`);
  if (!res.ok) throw new Error(`GET /api/setup-complete failed: ${res.status}`);
  const body = await res.json();
  return body.results;
}

async function ensureMultiUserMode() {
  const state = await getSetupState();
  if (state.MultiUserMode) {
    log('Multi-user mode already enabled -- skipping admin creation.');
    return;
  }

  log('Enabling multi-user mode and creating the admin account...');
  const res = await fetch(`${BASE_URL}/api/system/enable-multi-user`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD }),
  });
  const body = await res.json();
  if (!res.ok || body.error) throw new Error(`POST /api/system/enable-multi-user failed: ${body.error ?? res.status}`);
}

/**
 * Confirmed live: this is a GENUINELY SEPARATE flag from MultiUserMode.
 * Completing /api/system/enable-multi-user alone still leaves the web
 * client redirecting every visit to /onboarding (`PrivateRoute`'s
 * `System.isOnboardingComplete()` check) -- the UI treats "an admin
 * exists" and "onboarding is done" as two different questions. Without
 * this call, every UI-driven test would hit the onboarding wizard instead
 * of the real login page.
 */
async function ensureOnboardingComplete(token) {
  const res = await fetchWithRetry(`${BASE_URL}/api/onboarding`);
  const body = await res.json();
  if (body.onboardingComplete) {
    log('Onboarding already marked complete -- skipping.');
    return;
  }

  log('Marking onboarding complete...');
  const markRes = await fetchWithRetry(`${BASE_URL}/api/onboarding`, {
    method: 'POST',
    headers: authHeaders(token),
  });
  if (!markRes.ok) throw new Error(`POST /api/onboarding failed: ${markRes.status}`);
}

async function loginAsAdmin() {
  const res = await fetch(`${BASE_URL}/api/request-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD }),
  });
  const body = await res.json();
  if (!res.ok || !body.valid) throw new Error(`Admin login failed: ${JSON.stringify(body)}`);
  return body.token;
}

function authHeaders(token) {
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

async function ensureApiKey(token) {
  const listRes = await fetch(`${BASE_URL}/api/admin/api-keys`, { headers: authHeaders(token) });
  const list = await listRes.json();
  const existing = list.apiKeys?.find((k) => k.name === API_KEY_NAME);
  if (existing) {
    log(`API key "${API_KEY_NAME}" already exists.`);
    return existing.secret;
  }

  log(`Issuing a new API key "${API_KEY_NAME}"...`);
  const res = await fetch(`${BASE_URL}/api/admin/generate-api-key`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ name: API_KEY_NAME }),
  });
  const body = await res.json();
  if (!res.ok || body.error) throw new Error(`POST /api/admin/generate-api-key failed: ${body.error ?? res.status}`);
  return body.apiKey.secret;
}

function lemonadeModelDownloaded() {
  const raw = execSync(
    `docker exec ${CONTAINER_NAME} curl -s http://localhost:${LEMONADE_INTERNAL_PORT}/api/v1/models`,
  ).toString();
  const parsed = JSON.parse(raw);
  return parsed.data?.some((m) => m.id === LLM_MODEL && m.downloaded);
}

/**
 * The embedded Lemonade server starts automatically on container boot (the
 * container logs confirm "lemond started on port 13355" immediately), but
 * it has to download and install its own `lemond` binary first -- on a
 * genuinely fresh container, the very first `docker exec curl` against it
 * can fail outright (curl exit 7, connection refused) because nothing is
 * listening on that port yet. This polls until it responds rather than
 * assuming a fixed delay is enough.
 */
async function waitForLemonadeReady() {
  log('Waiting for the embedded Lemonade engine to finish installing...');
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      execSync(`docker exec ${CONTAINER_NAME} curl -sf http://localhost:${LEMONADE_INTERNAL_PORT}/api/v1/health`, {
        stdio: 'pipe',
      });
      log('Lemonade engine is ready.');
      return;
    } catch {
      // Not ready yet.
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error('Embedded Lemonade engine never became reachable within 60s');
}

async function ensureModelDownloaded() {
  await waitForLemonadeReady();
  if (lemonadeModelDownloaded()) {
    log(`Model "${LLM_MODEL}" already downloaded -- skipping.`);
    return;
  }

  log(`Downloading model "${LLM_MODEL}" via the embedded Lemonade engine (this can take a while)...`);
  execSync(
    `docker exec ${CONTAINER_NAME} curl -s -X POST http://localhost:${LEMONADE_INTERNAL_PORT}/api/v1/pull ` +
      `-H "Content-Type: application/json" -d "{\\"model_name\\":\\"${LLM_MODEL}\\"}"`,
    { stdio: 'pipe', timeout: 10 * 60 * 1000 },
  );
  if (!lemonadeModelDownloaded()) throw new Error(`Model "${LLM_MODEL}" did not report as downloaded after pull`);
}

async function ensureLlmProviderConfigured(token) {
  const state = await getSetupState();
  if (state.LLMProvider === 'embedded_lemonade') {
    log('LLM provider already set to embedded_lemonade -- skipping.');
    return;
  }

  log('Configuring the embedded Lemonade engine as the system LLM provider...');
  const res = await fetchWithRetry(`${BASE_URL}/api/system/update-env`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ LLMProvider: 'embedded_lemonade', EmbeddedLemonadeModelPref: LLM_MODEL }),
  });
  const body = await res.json();
  if (!res.ok || body.error) throw new Error(`POST /api/system/update-env failed: ${JSON.stringify(body)}`);
}

/**
 * Confirmed live: the UI's thread-based chat always routes through
 * AnythingLLM's agent/tool framework (not just the plain RAG chat path the
 * `/v1/workspace/:slug/chat` API call uses) -- a tool-calling-capable model
 * like Qwen3 can non-deterministically choose to invoke "web-browsing" or
 * "web-scraping" instead of just answering from the already-retrieved
 * document context, producing a WRONG or "not available" answer even
 * though the correct context was genuinely retrieved. Disabling these two
 * default skills is attempted here as a best-effort mitigation, but the
 * write was NOT confirmed to actually persist against this server version's
 * `GET /api/admin/system-preferences-for?labels=disabled_agent_skills`
 * (it reports success but reads back empty; root cause not tracked down).
 * Regardless of whether this step actually takes effect, the agentic
 * thread-chat path is not relied on for correctness anywhere in this
 * suite -- every deterministic citation/answer-correctness assertion uses
 * the plain `/v1/workspace/:slug/chat` API endpoint instead, which was
 * confirmed live (repeatedly) to never invoke tools and to reliably return
 * the right answer with the right citation.
 */
async function ensureAgentSkillsDisabled(token) {
  const res = await fetchWithRetry(
    `${BASE_URL}/api/admin/system-preferences-for?labels=disabled_agent_skills`,
    { headers: authHeaders(token) },
  );
  const body = await res.json();
  const current = body.settings?.disabled_agent_skills ?? [];
  if (current.includes('web-browsing') && current.includes('web-scraping')) {
    log('web-browsing/web-scraping agent skills already disabled -- skipping.');
    return;
  }

  log('Disabling the web-browsing and web-scraping default agent skills...');
  const updateRes = await fetchWithRetry(`${BASE_URL}/api/admin/system-preferences`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ disabled_agent_skills: ['web-browsing', 'web-scraping'] }),
  });
  const updateBody = await updateRes.json();
  if (!updateRes.ok || !updateBody.success) {
    throw new Error(`POST /api/admin/system-preferences failed: ${JSON.stringify(updateBody)}`);
  }
}

async function ensureFixtureWorkspace(apiKey) {
  const listRes = await fetch(`${BASE_URL}/api/v1/workspaces`, { headers: { Authorization: `Bearer ${apiKey}` } });
  const list = await listRes.json();
  if (list.workspaces?.some((w) => w.slug === FIXTURE_WORKSPACE)) {
    log(`Workspace "${FIXTURE_WORKSPACE}" already exists -- skipping creation.`);
    return;
  }

  log(`Creating fixture workspace "${FIXTURE_WORKSPACE}"...`);
  const res = await fetch(`${BASE_URL}/api/v1/workspace/new`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'QA Fixture Workspace' }),
  });
  const body = await res.json();
  if (!res.ok || !body.workspace) throw new Error(`POST /api/v1/workspace/new failed: ${JSON.stringify(body)}`);
  if (body.workspace.slug !== FIXTURE_WORKSPACE) {
    throw new Error(
      `Expected workspace slug "${FIXTURE_WORKSPACE}" but server assigned "${body.workspace.slug}" -- ` +
        'a prior run may have left a differently-named workspace behind.',
    );
  }
}

async function ensureFixtureDocumentsEmbedded(apiKey) {
  const docsRes = await fetch(`${BASE_URL}/api/v1/workspace/${FIXTURE_WORKSPACE}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  const docsBody = await docsRes.json();
  const alreadyEmbedded = new Set(
    (docsBody.workspace?.[0]?.documents ?? []).map((d) => d.metadata && JSON.parse(d.metadata).title),
  );

  const toAdd = [];
  for (const fixture of FIXTURES) {
    if (alreadyEmbedded.has(fixture.title)) {
      log(`Fixture "${fixture.title}" already embedded in the workspace -- skipping.`);
      continue;
    }

    log(`Uploading fixture "${fixture.title}"...`);
    const form = new FormData();
    form.append('file', new Blob([fixture.content], { type: 'text/plain' }), fixture.file);
    const uploadRes = await fetch(
      `${BASE_URL}/api/v1/document/upload?addToWorkspaces=${FIXTURE_WORKSPACE}`,
      { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: form },
    );
    const uploadBody = await uploadRes.json();
    if (!uploadRes.ok || !uploadBody.success) {
      throw new Error(`Uploading "${fixture.title}" failed: ${JSON.stringify(uploadBody)}`);
    }
    toAdd.push(uploadBody.documents[0].location);
  }

  if (toAdd.length === 0) return;

  log(`Embedding ${toAdd.length} newly-uploaded fixture document(s) into the workspace...`);
  const embedRes = await fetch(`${BASE_URL}/api/v1/workspace/${FIXTURE_WORKSPACE}/update-embeddings`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ adds: toAdd }),
  });
  const embedBody = await embedRes.json();
  if (!embedRes.ok) throw new Error(`POST update-embeddings failed: ${JSON.stringify(embedBody)}`);
}

async function main() {
  await waitForHealth();
  await ensureMultiUserMode();

  const token = await loginAsAdmin();
  await ensureOnboardingComplete(token);
  const apiKey = await ensureApiKey(token);

  await ensureModelDownloaded();
  await ensureLlmProviderConfigured(token);
  await ensureAgentSkillsDisabled(token);

  await ensureFixtureWorkspace(apiKey);
  await ensureFixtureDocumentsEmbedded(apiKey);

  log('');
  log('Provisioning complete.');
  log(`  Admin: ${ADMIN_USERNAME} / ${ADMIN_PASSWORD}`);
  log(`  API key: ${apiKey}`);
  log('');
  console.log(`ANYTHINGLLM_ADMIN_API_KEY=${apiKey}`);
  // Unlike the API key (freshly generated per run), the admin password is
  // a fixed, non-randomized value this script itself always sets --
  // printed here in the same KEY=value format so setup-anythingllm's
  // composite action can export it into $GITHUB_ENV the same way, since
  // config.ts/ConfigReader deliberately carry no real credential as a
  // fallback default (see docs) and otherwise have no way to know it in CI.
  console.log(`ANYTHINGLLM_ADMIN_PASSWORD=${ADMIN_PASSWORD}`);
}

main().catch((err) => {
  console.error('[provision-anythingllm] FAILED:', err);
  process.exit(1);
});
