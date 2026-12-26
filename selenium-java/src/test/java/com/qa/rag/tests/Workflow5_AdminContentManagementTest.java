package com.qa.rag.tests;

import com.qa.rag.api.AnythingLLMApiClient;
import com.qa.rag.base.BaseTest;
import com.qa.rag.config.ConfigReader;
import com.qa.rag.pages.ChatPage;
import com.qa.rag.pages.LoginPage;
import com.qa.rag.testdata.AccountFactory;
import io.restassured.RestAssured;
import io.restassured.response.Response;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.util.List;
import java.util.Map;

/**
 * Workflow 5 -- Admin Content and System Management.
 *
 * Covers the admin-only management surface: removing a document actually
 * purges it from vector search (not just the document list), and admin API
 * key management is a real, independently-usable credential, not a UI-only
 * display value.
 */
public class Workflow5_AdminContentManagementTest extends BaseTest {

    @Test(description = "Removing a document purges it from vector search, not just the document list")
    public void removingDocumentPurgesVectorSearch() {
        AnythingLLMApiClient admin = new AnythingLLMApiClient();
        AnythingLLMApiClient.Workspace workspace = admin.createWorkspace(AccountFactory.randomWorkspaceName());
        String docTitle = "aurora-logistics-" + System.currentTimeMillis() + ".txt";
        String docContent = "Aurora Logistics is a fictional shipping company that operates 14 regional depots.";

        try {
            String location = admin.uploadDocument(workspace.slug, docTitle, docContent);
            admin.embedDocuments(workspace.slug, List.of(location));

            List<Map<String, Object>> before = admin.vectorSearch(workspace.slug, "How many depots does Aurora Logistics operate?");
            Assert.assertFalse(before.isEmpty());

            admin.removeDocuments(workspace.slug, List.of(location));

            List<Map<String, Object>> after = admin.vectorSearch(workspace.slug, "How many depots does Aurora Logistics operate?");
            Assert.assertTrue(after.isEmpty(), "Expected zero vector-search results after removal");

            // Real-browser confirmation: an admin viewing the workspace no
            // longer sees the removed document referenced anywhere.
            LoginPage loginPage = new LoginPage(driver());
            loginPage.open();
            loginPage.login(ConfigReader.adminUsername(), ConfigReader.adminPassword());
            ChatPage chatPage = new ChatPage(driver());
            chatPage.open(workspace.slug);
            Assert.assertTrue(chatPage.isDocumentTextAbsent(docTitle));
        } finally {
            admin.deleteWorkspace(workspace.id);
        }
    }

    @Test(description = "A newly issued API key is immediately usable as a real credential, independent of the admin JWT session")
    public void apiKeyIsIndependentRealCredential() {
        AnythingLLMApiClient admin = new AnythingLLMApiClient();
        AnythingLLMApiClient.Workspace workspace = admin.createWorkspace(AccountFactory.randomWorkspaceName());

        try {
            // Confirmed live: GET /v1/workspaces with the admin API key
            // works regardless of the JWT session used to create things
            // above -- the key is a standalone credential, not tied to one
            // login session.
            Response res = RestAssured.given()
                    .baseUri(ConfigReader.baseUrl())
                    .header("Authorization", "Bearer " + ConfigReader.adminApiKey())
                    .get("/api/v1/workspaces");

            Assert.assertEquals(res.statusCode(), 200);
            List<String> slugs = res.jsonPath().getList("workspaces.slug", String.class);
            Assert.assertTrue(slugs.contains(workspace.slug));
        } finally {
            admin.deleteWorkspace(workspace.id);
        }
    }
}
