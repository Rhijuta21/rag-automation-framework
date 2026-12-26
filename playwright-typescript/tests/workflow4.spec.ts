import { test, expect } from '@playwright/test';
import { AnythingLLMApiClient } from '../fixtures/anythingLLMApiClient';
import { LoginPage } from '../pages/LoginPage';
import { randomAccount, randomWorkspaceName } from '../test-data/userFactory';

/**
 * Workflow 4 -- Workspace Permissions and Sharing.
 *
 * Workspace membership (/api/admin/workspaces/:id/update-users) is a
 * genuine access-control boundary, not just a UI convenience filter:
 * a Default-role user not added to a workspace cannot see it at all via
 * their own authenticated session, confirmed through a real per-user JWT
 * login (not the admin API key, which has full system-wide access
 * regardless of membership -- see AnythingLLMApiClient's class comment).
 */
test.describe('Workflow 4 - Workspace Permissions and Sharing', () => {
  test('a Default user only sees workspaces they are a member of', async ({ page }) => {
    const admin = await AnythingLLMApiClient.forAdmin();
    const memberAccount = randomAccount();
    const outsiderAccount = randomAccount();
    let memberId: number | undefined;
    let outsiderId: number | undefined;
    let workspaceId: number | undefined;

    try {
      const member = await admin.createUser(memberAccount.username, memberAccount.password, 'default');
      memberId = member.id;
      const outsider = await admin.createUser(outsiderAccount.username, outsiderAccount.password, 'default');
      outsiderId = outsider.id;

      const workspace = await admin.createWorkspace(randomWorkspaceName());
      workspaceId = workspace.id;
      await admin.setWorkspaceMembers(workspace.id, [member.id]);

      const { token: memberToken } = await admin.loginAs(memberAccount.username, memberAccount.password);
      const memberVisible = await admin.listWorkspacesVisibleTo(memberToken);
      expect(memberVisible.map((w) => w.slug)).toContain(workspace.slug);

      const { token: outsiderToken } = await admin.loginAs(outsiderAccount.username, outsiderAccount.password);
      const outsiderVisible = await admin.listWorkspacesVisibleTo(outsiderToken);
      expect(outsiderVisible.map((w) => w.slug)).not.toContain(workspace.slug);

      // Real-browser confirmation for the member: the workspace link
      // genuinely renders in their own sidebar after a real UI login.
      const loginPage = new LoginPage(page);
      await loginPage.open();
      await loginPage.login(memberAccount.username, memberAccount.password);
      await expect(page.locator(`a[href="/workspace/${workspace.slug}"]`)).toBeVisible();
    } finally {
      if (workspaceId) await admin.deleteWorkspace(workspaceId);
      if (memberId) await admin.deleteUser(memberId);
      if (outsiderId) await admin.deleteUser(outsiderId);
    }
  });

  test("a Manager's permissions include document management but not LLM/provider settings", async () => {
    const admin = await AnythingLLMApiClient.forAdmin();
    const managerAccount = randomAccount();
    let managerId: number | undefined;

    try {
      const manager = await admin.createUser(managerAccount.username, managerAccount.password, 'manager');
      managerId = manager.id;

      const { permissions } = await admin.loginAs(managerAccount.username, managerAccount.password);

      // Confirmed live by comparing a real Manager login against a real
      // Admin login: Manager gets workspace/document/user management, but
      // specifically NOT aiProviders.manage or apiKeys.manage -- the
      // boundary the research proposal called out (manages docs, not
      // LLM/vector-DB settings).
      expect(permissions).toContain('documents.manage');
      expect(permissions).toContain('workspaces.members');
      expect(permissions).not.toContain('aiProviders.manage');
      expect(permissions).not.toContain('apiKeys.manage');
    } finally {
      if (managerId) await admin.deleteUser(managerId);
    }
  });
});
