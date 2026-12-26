import { test, expect } from '@playwright/test';
import { AnythingLLMApiClient } from '../fixtures/anythingLLMApiClient';
import { LoginPage } from '../pages/LoginPage';
import { ChatPage } from '../pages/ChatPage';
import { config } from '../fixtures/config';

/**
 * Workflow 3 -- Chat Q&A with Citation Verification.
 *
 * Uses the pre-embedded fixture workspace (two independent documents,
 * provisioned by docker/provision-anythingllm.mjs) to prove the RAG
 * pipeline answers correctly AND cites the right source -- not just that
 * SOME plausible-sounding text comes back. The UI half of this test
 * exercises the real chat interaction; the correctness assertion itself
 * goes through the deterministic, non-agentic API endpoint (see
 * AnythingLLMApiClient's class-level comment for why).
 */
test.describe('Workflow 3 - Chat Q&A with Citation Verification', () => {
  test('a question about one fixture document returns the correct answer and cites only that document', async ({ page }) => {
    // Two sequential chat() calls -- confirmed live, this model's generation
    // time alone can reach ~150s per call under slower conditions, which
    // can exceed the global 240s timeout for two calls plus UI overhead.
    test.setTimeout(420_000);
    const admin = await AnythingLLMApiClient.forAdmin();

    const loginPage = new LoginPage(page);
    await loginPage.open();
    await loginPage.login(config.adminUsername, config.adminPassword);

    const chatPage = new ChatPage(page);
    await chatPage.open(config.fixtureWorkspaceSlug);
    await chatPage.sendMessage('Hello, this is a UI interaction smoke check.');
    await chatPage.expectMessageEchoed('Hello, this is a UI interaction smoke check.');

    const zenithResult = await admin.chat(config.fixtureWorkspaceSlug, 'How much weight can the ZR-9000 lift?');
    expect(zenithResult.answer).toContain('2,000');
    expect(zenithResult.sources.map((s) => s.title)).toContain('zenith-robotics.txt');
    expect(zenithResult.sources.map((s) => s.title)).not.toContain('lumen-foods.txt');

    const lumenResult = await admin.chat(config.fixtureWorkspaceSlug, 'What was Lumen Foods revenue growth?');
    expect(lumenResult.answer).toContain('18');
    expect(lumenResult.sources.map((s) => s.title)).toContain('lumen-foods.txt');
    expect(lumenResult.sources.map((s) => s.title)).not.toContain('zenith-robotics.txt');
  });

  test('a genuinely irrelevant query retrieves no fixture document (similarity threshold filters it out)', async () => {
    const admin = await AnythingLLMApiClient.forAdmin();

    // Confirmed live against the real similarityThreshold (0.25 default):
    // an unrelated query returns zero results, not just a low-score match --
    // checked directly via vector-search rather than a full chat() call,
    // since this is purely a retrieval-filtering question, not a generation-
    // quality one.
    const results = await admin.vectorSearch(
      config.fixtureWorkspaceSlug,
      'What is the capital city of a country called Freedonia?',
    );
    expect(results).toHaveLength(0);
  });
});
