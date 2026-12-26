import { test, expect } from '@playwright/test';
import { AnythingLLMApiClient } from '../fixtures/anythingLLMApiClient';
import { LoginPage } from '../pages/LoginPage';
import { ChatPage } from '../pages/ChatPage';
import { config } from '../fixtures/config';
import { randomWorkspaceName } from '../test-data/userFactory';
import { writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * Workflow 2 -- Document Upload and Embedding Pipeline.
 *
 * Confirmed live: uploading a document (via UI OR API) only STAGES it --
 * it is NOT queryable via vector-search or chat until a SEPARATE
 * update-embeddings call actually embeds it into the workspace's vector
 * store. This test proves both halves independently: the document is
 * genuinely unqueryable right after upload, and genuinely queryable only
 * after the explicit embed step.
 */
test.describe('Workflow 2 - Document Upload and Embedding Pipeline', () => {
  test('an uploaded document is unqueryable until explicitly embedded, then becomes queryable', async ({ page }) => {
    const admin = await AnythingLLMApiClient.forAdmin();
    const workspace = await admin.createWorkspace(randomWorkspaceName());
    const docTitle = `orion-analytics-${Date.now()}.txt`;
    const docContent =
      'Orion Analytics is a fictional data visualization company founded in 2021. ' +
      'Their core product, OrionBoard, serves 340 enterprise customers as of this year.';

    try {
      // UI interaction: demonstrate the real user-facing attach-to-chat flow.
      const loginPage = new LoginPage(page);
      await loginPage.open();
      await loginPage.login(config.adminUsername, config.adminPassword);

      const chatPage = new ChatPage(page);
      await chatPage.open(workspace.slug);

      const tmpFile = path.join(tmpdir(), docTitle);
      writeFileSync(tmpFile, docContent);
      try {
        await chatPage.attachFileToChat(tmpFile);
        await chatPage.expectUploadedDocumentListed(docTitle);
      } finally {
        // Confirmed live (Windows): the browser process can hold the file
        // handle open briefly after the upload completes -- a short wait
        // avoids a spurious EBUSY, and cleanup failing outright still
        // isn't worth failing the test over (it's an OS temp file).
        await page.waitForTimeout(1_000);
        try {
          unlinkSync(tmpFile);
        } catch {
          // Best-effort cleanup only.
        }
      }

      // API: the real persistent pipeline. Upload stages it...
      const { location } = await admin.uploadDocument(workspace.slug, docTitle, docContent);

      const resultsBeforeEmbedding = await admin.vectorSearch(workspace.slug, 'How many customers does OrionBoard have?');
      expect(resultsBeforeEmbedding).toHaveLength(0);

      // ...and only the explicit embed call makes it queryable.
      await admin.embedDocuments(workspace.slug, [location]);

      const resultsAfterEmbedding = await admin.vectorSearch(workspace.slug, 'How many customers does OrionBoard have?');
      expect(resultsAfterEmbedding.length).toBeGreaterThan(0);
      expect(resultsAfterEmbedding[0].metadata.title).toBe(docTitle);
    } finally {
      await admin.deleteWorkspace(workspace.id);
    }
  });
});
