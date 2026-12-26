import { test, expect } from '@playwright/test';
import { AnythingLLMApiClient } from '../fixtures/anythingLLMApiClient';
import { LoginPage } from '../pages/LoginPage';
import { ChatPage } from '../pages/ChatPage';
import { randomAccount, randomWorkspaceName } from '../test-data/userFactory';

/**
 * Workflow 1 -- User Onboarding & Authentication.
 *
 * An admin creates a real Default-role user via the API (confirmed live:
 * /v1/admin/users/new is only reachable once multi-user mode is enabled --
 * this is the same account-creation path a real admin would use), the user
 * logs in through the real web UI, lands on a workspace they're a member
 * of, and signs out cleanly back to the login screen.
 */
test.describe('Workflow 1 - User Onboarding & Authentication', () => {
  test('a newly created user can log in, see their workspace, and sign out', async ({ page }) => {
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

      const loginPage = new LoginPage(page);
      await loginPage.open();
      await loginPage.login(account.username, account.password);

      const chatPage = new ChatPage(page);
      await expect(page.locator(`a[href="/workspace/${workspace.slug}"]`)).toBeVisible();

      await chatPage.signOut();
    } finally {
      if (workspaceId) await admin.deleteWorkspace(workspaceId);
      if (userId) await admin.deleteUser(userId);
    }
  });

  test('a wrong password is rejected with a real error, not a silent failure', async ({ page }) => {
    const admin = await AnythingLLMApiClient.forAdmin();
    const account = randomAccount();
    let userId: number | undefined;

    try {
      const user = await admin.createUser(account.username, account.password, 'default');
      userId = user.id;

      const loginPage = new LoginPage(page);
      await loginPage.open();
      await page.fill('input[name="username"]', account.username);
      await page.fill('input[name="password"]', 'definitely-the-wrong-password');
      await page.click('button[type="submit"]');

      await expect(page.locator('input[name="username"]')).toBeVisible();
      expect(await loginPage.isErrorShown()).toBe(true);
    } finally {
      if (userId) await admin.deleteUser(userId);
    }
  });
});
