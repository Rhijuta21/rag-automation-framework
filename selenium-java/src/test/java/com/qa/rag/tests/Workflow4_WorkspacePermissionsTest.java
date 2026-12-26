package com.qa.rag.tests;

import com.qa.rag.api.AnythingLLMApiClient;
import com.qa.rag.base.BaseTest;
import com.qa.rag.pages.LoginPage;
import com.qa.rag.testdata.Account;
import com.qa.rag.testdata.AccountFactory;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Workflow 4 -- Workspace Permissions and Sharing.
 *
 * Workspace membership (/api/admin/workspaces/:id/update-users) is a
 * genuine access-control boundary, not just a UI convenience filter:
 * a Default-role user not added to a workspace cannot see it at all via
 * their own authenticated session, confirmed through a real per-user JWT
 * login (not the admin API key, which has full system-wide access
 * regardless of membership).
 */
public class Workflow4_WorkspacePermissionsTest extends BaseTest {

    @Test(description = "A Default user only sees workspaces they are a member of")
    public void defaultUserOnlySeesMemberWorkspaces() {
        AnythingLLMApiClient admin = new AnythingLLMApiClient();
        Account memberAccount = AccountFactory.randomAccount();
        Account outsiderAccount = AccountFactory.randomAccount();
        Integer memberId = null;
        Integer outsiderId = null;
        Integer workspaceId = null;

        try {
            AnythingLLMApiClient.User member = admin.createUser(memberAccount.username, memberAccount.password, "default");
            memberId = member.id;
            AnythingLLMApiClient.User outsider = admin.createUser(outsiderAccount.username, outsiderAccount.password, "default");
            outsiderId = outsider.id;

            AnythingLLMApiClient.Workspace workspace = admin.createWorkspace(AccountFactory.randomWorkspaceName());
            workspaceId = workspace.id;
            admin.setWorkspaceMembers(workspace.id, List.of(member.id));

            AnythingLLMApiClient.LoginResult memberLogin = admin.loginAs(memberAccount.username, memberAccount.password);
            List<String> memberSlugs = slugsOf(admin.listWorkspacesVisibleTo(memberLogin.token));
            Assert.assertTrue(memberSlugs.contains(workspace.slug));

            AnythingLLMApiClient.LoginResult outsiderLogin = admin.loginAs(outsiderAccount.username, outsiderAccount.password);
            List<String> outsiderSlugs = slugsOf(admin.listWorkspacesVisibleTo(outsiderLogin.token));
            Assert.assertFalse(outsiderSlugs.contains(workspace.slug));

            // Real-browser confirmation for the member: the workspace link
            // genuinely renders in their own sidebar after a real UI login.
            LoginPage loginPage = new LoginPage(driver());
            loginPage.open();
            loginPage.login(memberAccount.username, memberAccount.password);
            boolean linkVisible = !driver()
                    .findElements(org.openqa.selenium.By.cssSelector("a[href='/workspace/" + workspace.slug + "']"))
                    .isEmpty();
            Assert.assertTrue(linkVisible);
        } finally {
            if (workspaceId != null) admin.deleteWorkspace(workspaceId);
            if (memberId != null) admin.deleteUser(memberId);
            if (outsiderId != null) admin.deleteUser(outsiderId);
        }
    }

    @Test(description = "A Manager's permissions include document management but not LLM/provider settings")
    public void managerPermissionsExcludeProviderSettings() {
        AnythingLLMApiClient admin = new AnythingLLMApiClient();
        Account managerAccount = AccountFactory.randomAccount();
        Integer managerId = null;

        try {
            AnythingLLMApiClient.User manager = admin.createUser(managerAccount.username, managerAccount.password, "manager");
            managerId = manager.id;

            AnythingLLMApiClient.LoginResult login = admin.loginAs(managerAccount.username, managerAccount.password);

            // Confirmed live by comparing a real Manager login against a
            // real Admin login: Manager gets workspace/document/user
            // management, but specifically NOT aiProviders.manage or
            // apiKeys.manage (manages docs, not LLM/vector-DB settings).
            Assert.assertTrue(login.permissions.contains("documents.manage"));
            Assert.assertTrue(login.permissions.contains("workspaces.members"));
            Assert.assertFalse(login.permissions.contains("aiProviders.manage"));
            Assert.assertFalse(login.permissions.contains("apiKeys.manage"));
        } finally {
            if (managerId != null) admin.deleteUser(managerId);
        }
    }

    private List<String> slugsOf(List<Map<String, Object>> workspaces) {
        return workspaces.stream().map(w -> (String) w.get("slug")).collect(Collectors.toList());
    }
}
