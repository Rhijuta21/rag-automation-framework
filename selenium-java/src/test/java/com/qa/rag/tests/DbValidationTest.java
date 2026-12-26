package com.qa.rag.tests;

import com.qa.rag.api.AnythingLLMApiClient;
import com.qa.rag.base.BaseTest;
import com.qa.rag.db.DbHelper;
import com.qa.rag.testdata.Account;
import com.qa.rag.testdata.AccountFactory;
import org.json.JSONObject;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.util.List;

/**
 * Ground-truth database assertions against AnythingLLM's own SQLite file --
 * every value checked here was produced by a REAL API call, never written
 * directly by this test, so a pass confirms AnythingLLM's own code path
 * actually persisted it, not that this test's setup logic did.
 */
public class DbValidationTest extends BaseTest {

    @Test(description = "A newly created user is persisted in the users table with the right role")
    public void newUserPersistedWithCorrectRole() {
        AnythingLLMApiClient admin = new AnythingLLMApiClient();
        Account account = AccountFactory.randomAccount();
        Integer userId = null;

        try {
            AnythingLLMApiClient.User user = admin.createUser(account.username, account.password, "manager");
            userId = user.id;

            Assert.assertTrue(DbHelper.userExists(account.username));
            Assert.assertEquals(DbHelper.getUserRole(account.username), "manager");
        } finally {
            if (userId != null) admin.deleteUser(userId);
        }
    }

    @Test(description = "Workspace membership assigned via the API is reflected in the workspace_users join table")
    public void workspaceMembershipReflectedInJoinTable() {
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

            Assert.assertTrue(DbHelper.getWorkspaceMemberUsernames(workspace.slug).contains(account.username));
        } finally {
            if (workspaceId != null) admin.deleteWorkspace(workspaceId);
            if (userId != null) admin.deleteUser(userId);
        }
    }

    @Test(description = "Embedding a document increases the workspace_documents count for that workspace")
    public void embeddingDocumentIncreasesDocumentCount() {
        AnythingLLMApiClient admin = new AnythingLLMApiClient();
        AnythingLLMApiClient.Workspace workspace = admin.createWorkspace(AccountFactory.randomWorkspaceName());

        try {
            Assert.assertEquals(DbHelper.getWorkspaceDocumentCount(workspace.slug), 0);

            String location = admin.uploadDocument(
                    workspace.slug,
                    "db-check-" + System.currentTimeMillis() + ".txt",
                    "Meridian Textiles is a fictional fabric manufacturer founded in 2015.");
            admin.embedDocuments(workspace.slug, List.of(location));

            Assert.assertEquals(DbHelper.getWorkspaceDocumentCount(workspace.slug), 1);
        } finally {
            admin.deleteWorkspace(workspace.id);
        }
    }

    @Test(description = "A real chat exchange is persisted with its answer and citation in the chat's own response JSON")
    public void realChatExchangePersistedWithAnswerAndCitation() {
        AnythingLLMApiClient admin = new AnythingLLMApiClient();
        AnythingLLMApiClient.Workspace workspace = admin.createWorkspace(AccountFactory.randomWorkspaceName());
        String docTitle = "db-chat-check-" + System.currentTimeMillis() + ".txt";

        try {
            String location = admin.uploadDocument(
                    workspace.slug,
                    docTitle,
                    "Meridian Textiles reported 212 employees as of their latest annual report.");
            admin.embedDocuments(workspace.slug, List.of(location));

            admin.chat(workspace.slug, "How many employees does Meridian Textiles have?");

            DbHelper.PersistedChat persisted = DbHelper.getLastChatForWorkspace(workspace.slug);
            Assert.assertNotNull(persisted);

            JSONObject parsed = new JSONObject(persisted.response);
            Assert.assertTrue(parsed.getString("text").contains("212"));

            boolean citesDocument = false;
            for (int i = 0; i < parsed.getJSONArray("sources").length(); i++) {
                if (docTitle.equals(parsed.getJSONArray("sources").getJSONObject(i).getString("title"))) {
                    citesDocument = true;
                }
            }
            Assert.assertTrue(citesDocument, "Expected the persisted response to cite " + docTitle);
        } finally {
            admin.deleteWorkspace(workspace.id);
        }
    }
}
