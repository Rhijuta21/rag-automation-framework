package com.qa.rag.tests;

import com.qa.rag.api.AnythingLLMApiClient;
import com.qa.rag.base.BaseTest;
import com.qa.rag.pages.ChatPage;
import com.qa.rag.pages.LoginPage;
import com.qa.rag.testdata.Account;
import com.qa.rag.testdata.AccountFactory;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.util.List;

/**
 * Workflow 1 -- User Onboarding & Authentication.
 *
 * An admin creates a real Default-role user via the API (confirmed live:
 * /v1/admin/users/new is only reachable once multi-user mode is enabled --
 * this is the same account-creation path a real admin would use), the user
 * logs in through the real web UI, lands on a workspace they're a member
 * of, and signs out cleanly back to the login screen.
 */
public class Workflow1_OnboardingAuthenticationTest extends BaseTest {

    @Test(description = "A newly created user can log in, see their workspace, and sign out")
    public void newUserCanLoginSeeWorkspaceAndSignOut() {
        AnythingLLMApiClient admin = new AnythingLLMApiClient();
        Account account = AccountFactory.randomAccount();
        Integer userId = null;
        Integer workspaceId = null;

        try {
            AnythingLLMApiClient.User user = admin.createUser(account.username, account.password, "default");
            userId = user.id;

            AnythingLLMApiClient.Workspace workspace = admin.createWorkspace(AccountFactory.randomWorkspaceName());
            workspaceId = workspace.id;
            admin.setWorkspaceMembers(workspace.id, List.of(user.id));

            LoginPage loginPage = new LoginPage(driver());
            loginPage.open();
            loginPage.login(account.username, account.password);

            boolean workspaceLinkVisible = !driver()
                    .findElements(org.openqa.selenium.By.cssSelector("a[href='/workspace/" + workspace.slug + "']"))
                    .isEmpty();
            Assert.assertTrue(workspaceLinkVisible, "Expected the member's own workspace link to be visible");

            new ChatPage(driver()).signOut();
        } finally {
            if (workspaceId != null) admin.deleteWorkspace(workspaceId);
            if (userId != null) admin.deleteUser(userId);
        }
    }

    @Test(description = "A wrong password is rejected with a real error, not a silent failure")
    public void wrongPasswordIsRejectedWithRealError() {
        AnythingLLMApiClient admin = new AnythingLLMApiClient();
        Account account = AccountFactory.randomAccount();
        Integer userId = null;

        try {
            AnythingLLMApiClient.User user = admin.createUser(account.username, account.password, "default");
            userId = user.id;

            LoginPage loginPage = new LoginPage(driver());
            loginPage.open();
            driver().findElement(org.openqa.selenium.By.cssSelector("input[name='username']")).sendKeys(account.username);
            driver().findElement(org.openqa.selenium.By.cssSelector("input[name='password']")).sendKeys("definitely-the-wrong-password");
            driver().findElement(org.openqa.selenium.By.cssSelector("button[type='submit']")).click();

            Assert.assertTrue(loginPage.isErrorShown(), "Expected a real login error message");
        } finally {
            if (userId != null) admin.deleteUser(userId);
        }
    }
}
