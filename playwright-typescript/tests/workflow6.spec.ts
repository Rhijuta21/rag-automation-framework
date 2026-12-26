import { test, expect } from '@playwright/test';
import { AnythingLLMApiClient } from '../fixtures/anythingLLMApiClient';
import { randomWorkspaceName } from '../test-data/userFactory';

/**
 * Workflow 6 -- Programmatic API-Driven Workflow.
 *
 * The entire RAG pipeline -- create workspace, upload, embed, ask,
 * verify citation, clean up -- driven purely through /v1/* REST calls,
 * no browser at all. Validates the API surface independently of the
 * frontend, the same role Workflow 6 plays in the OTT project.
 */
test.describe('Workflow 6 - Programmatic API-Driven Workflow', () => {
  test('create workspace, upload a document, embed it, and get a correctly cited answer, with no UI involved', async () => {
    const admin = await AnythingLLMApiClient.forAdmin();
    const workspace = await admin.createWorkspace(randomWorkspaceName());
    const docTitle = `vantage-robotics-${Date.now()}.txt`;
    const docContent =
      'Vantage Robotics is a fictional agricultural robotics company founded in 2018. ' +
      'Their main product, the VR-Harvester, can process 6 acres of crops per hour.';

    try {
      expect((await admin.vectorSearch(workspace.slug, 'VR-Harvester acres per hour'))).toHaveLength(0);

      const { location } = await admin.uploadDocument(workspace.slug, docTitle, docContent);
      await admin.embedDocuments(workspace.slug, [location]);

      const searchResults = await admin.vectorSearch(workspace.slug, 'How many acres per hour can the VR-Harvester process?');
      expect(searchResults.length).toBeGreaterThan(0);
      expect(searchResults[0].metadata.title).toBe(docTitle);

      const chatResult = await admin.chat(workspace.slug, 'How many acres per hour can the VR-Harvester process?');
      expect(chatResult.answer).toContain('6');
      expect(chatResult.sources.map((s) => s.title)).toContain(docTitle);
    } finally {
      await admin.deleteWorkspace(workspace.id);
    }
  });
});
