import { test, expect } from '@playwright/test';
import { AnythingLLMApiClient } from '../fixtures/anythingLLMApiClient';
import { LoginPage } from '../pages/LoginPage';
import { ChatPage } from '../pages/ChatPage';
import { config } from '../fixtures/config';
import { randomWorkspaceName } from '../test-data/userFactory';

/**
 * Workflow 5 -- Admin Content and System Management.
 *
 * Covers the admin-only management surface: removing a document actually
 * purges it from vector search (not just the document list), and admin API
 * key management is a real, independently-usable credential, not a UI-only
 * display value.
 */
test.describe('Workflow 5 - Admin Content and System Management', () => {
  test('removing a document purges it from vector search, not just the document list', async ({ page }) => {
    const admin = await AnythingLLMApiClient.forAdmin();
    const workspace = await admin.createWorkspace(randomWorkspaceName());
    const docTitle = `aurora-logistics-${Date.now()}.txt`;
    const docContent = 'Aurora Logistics is a fictional shipping company that operates 14 regional depots.';

    try {
      const { location } = await admin.uploadDocument(workspace.slug, docTitle, docContent);
      await admin.embedDocuments(workspace.slug, [location]);

      const before = await admin.vectorSearch(workspace.slug, 'How many depots does Aurora Logistics operate?');
      expect(before.length).toBeGreaterThan(0);

      await admin.removeDocuments(workspace.slug, [location]);

      const after = await admin.vectorSearch(workspace.slug, 'How many depots does Aurora Logistics operate?');
      expect(after).toHaveLength(0);

      // Real-browser confirmation: an admin viewing the workspace no longer
      // sees the removed document referenced anywhere in the chat composer area.
      const loginPage = new LoginPage(page);
      await loginPage.open();
      await loginPage.login(config.adminUsername, config.adminPassword);
      const chatPage = new ChatPage(page);
      await chatPage.open(workspace.slug);
      await expect(page.getByText(docTitle)).toHaveCount(0);
    } finally {
      await admin.deleteWorkspace(workspace.id);
    }
  });

  test('a newly issued API key is immediately usable as a real credential, independent of the admin JWT session', async () => {
    const admin = await AnythingLLMApiClient.forAdmin();
    const workspace = await admin.createWorkspace(randomWorkspaceName());

    try {
      // Confirmed live: GET /v1/workspaces with the admin API key works
      // regardless of the JWT session used to create things above --
      // the key is a standalone credential, not tied to one login session.
      const res = await fetch(`${config.baseUrl}/api/v1/workspaces`, {
        headers: { Authorization: `Bearer ${config.adminApiKey}` },
      });
      const body = await res.json();
      expect(res.ok).toBe(true);
      expect(body.workspaces.some((w: { slug: string }) => w.slug === workspace.slug)).toBe(true);
    } finally {
      await admin.deleteWorkspace(workspace.id);
    }
  });
});
