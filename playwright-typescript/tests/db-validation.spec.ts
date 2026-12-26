import { test, expect } from '@playwright/test';
import { AnythingLLMApiClient } from '../fixtures/anythingLLMApiClient';
import { randomAccount, randomWorkspaceName } from '../test-data/userFactory';
import * as db from '../../database-validation/db';

/**
 * Ground-truth database assertions against AnythingLLM's own SQLite file --
 * every value checked here was produced by a REAL API call, never written
 * directly by this test, so a pass confirms AnythingLLM's own code path
 * actually persisted it, not that this test's setup logic did.
 */
test.describe('Database Validation', () => {
  test('a newly created user is persisted in the users table with the right role', async () => {
    const admin = await AnythingLLMApiClient.forAdmin();
    const account = randomAccount();
    let userId: number | undefined;

    try {
      const user = await admin.createUser(account.username, account.password, 'manager');
      userId = user.id;

      expect(db.userExists(account.username)).toBe(true);
      expect(db.getUserRole(account.username)).toBe('manager');
    } finally {
      if (userId) await admin.deleteUser(userId);
    }
  });

  test('workspace membership assigned via the API is reflected in the workspace_users join table', async () => {
    const admin = await AnythingLLMApiClient.forAdmin();
    const account = randomAccount();
    let userId: number | undefined;
    let workspaceId: number | undefined;

    try {
      const user = await admin.createUser(account.username, account.password, 'default');
      userId = user.id;
      const workspace = await admin.createWorkspace(randomWorkspaceName());
      workspaceId = workspace.id;

      await admin.setWorkspaceMembers(workspace.id, [user.id]);

      expect(db.getWorkspaceMemberUsernames(workspace.slug)).toContain(account.username);
    } finally {
      if (workspaceId) await admin.deleteWorkspace(workspaceId);
      if (userId) await admin.deleteUser(userId);
    }
  });

  test('embedding a document increases the workspace_documents count for that workspace', async () => {
    const admin = await AnythingLLMApiClient.forAdmin();
    const workspace = await admin.createWorkspace(randomWorkspaceName());

    try {
      expect(db.getWorkspaceDocumentCount(workspace.slug)).toBe(0);

      const { location } = await admin.uploadDocument(
        workspace.slug,
        `db-check-${Date.now()}.txt`,
        'Meridian Textiles is a fictional fabric manufacturer founded in 2015.',
      );
      await admin.embedDocuments(workspace.slug, [location]);

      expect(db.getWorkspaceDocumentCount(workspace.slug)).toBe(1);
    } finally {
      await admin.deleteWorkspace(workspace.id);
    }
  });

  test("a real chat exchange is persisted with its answer and citation in the chat's own response JSON", async () => {
    const admin = await AnythingLLMApiClient.forAdmin();
    const workspace = await admin.createWorkspace(randomWorkspaceName());
    const docTitle = `db-chat-check-${Date.now()}.txt`;

    try {
      const { location } = await admin.uploadDocument(
        workspace.slug,
        docTitle,
        'Meridian Textiles reported 212 employees as of their latest annual report.',
      );
      await admin.embedDocuments(workspace.slug, [location]);

      await admin.chat(workspace.slug, 'How many employees does Meridian Textiles have?');

      const persisted = db.getLastChatForWorkspace(workspace.slug);
      expect(persisted).not.toBeNull();
      const parsedResponse = JSON.parse(persisted!.response);
      expect(parsedResponse.text).toContain('212');
      expect(parsedResponse.sources.some((s: { title: string }) => s.title === docTitle)).toBe(true);
    } finally {
      await admin.deleteWorkspace(workspace.id);
    }
  });
});
