package com.qa.rag.tests;

import com.qa.rag.api.AnythingLLMApiClient;
import com.qa.rag.base.BaseTest;
import com.qa.rag.config.ConfigReader;
import com.qa.rag.pages.ChatPage;
import com.qa.rag.pages.LoginPage;
import com.qa.rag.testdata.AccountFactory;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

/**
 * Workflow 2 -- Document Upload and Embedding Pipeline.
 *
 * Confirmed live: uploading a document (via UI OR API) only STAGES it -- it
 * is NOT queryable via vector-search or chat until a SEPARATE
 * update-embeddings call actually embeds it into the workspace's vector
 * store. This test proves both halves independently: the document is
 * genuinely unqueryable right after upload, and genuinely queryable only
 * after the explicit embed step.
 */
public class Workflow2_DocumentUploadEmbeddingTest extends BaseTest {

    @Test(description = "An uploaded document is unqueryable until explicitly embedded, then becomes queryable")
    public void uploadedDocumentRequiresExplicitEmbedding() throws IOException {
        AnythingLLMApiClient admin = new AnythingLLMApiClient();
        AnythingLLMApiClient.Workspace workspace = admin.createWorkspace(AccountFactory.randomWorkspaceName());
        String docTitle = "orion-analytics-" + System.currentTimeMillis() + ".txt";
        String docContent = "Orion Analytics is a fictional data visualization company founded in 2021. "
                + "Their core product, OrionBoard, serves 340 enterprise customers as of this year.";

        try {
            LoginPage loginPage = new LoginPage(driver());
            loginPage.open();
            loginPage.login(ConfigReader.adminUsername(), ConfigReader.adminPassword());

            ChatPage chatPage = new ChatPage(driver());
            chatPage.open(workspace.slug);

            Path tmpFile = Files.createTempFile("qa-upload-", "-" + docTitle);
            Files.writeString(tmpFile, docContent);
            try {
                chatPage.attachFileToChat(tmpFile.toAbsolutePath().toString());
                chatPage.expectUploadedDocumentListed(docTitle);
            } finally {
                Files.deleteIfExists(tmpFile);
            }

            String location = admin.uploadDocument(workspace.slug, docTitle, docContent);

            List<Map<String, Object>> before = admin.vectorSearch(workspace.slug, "How many customers does OrionBoard have?");
            Assert.assertTrue(before.isEmpty(), "Expected zero vector-search results before embedding");

            admin.embedDocuments(workspace.slug, List.of(location));

            List<Map<String, Object>> after = admin.vectorSearch(workspace.slug, "How many customers does OrionBoard have?");
            Assert.assertFalse(after.isEmpty(), "Expected vector-search results after embedding");
        } finally {
            admin.deleteWorkspace(workspace.id);
        }
    }
}
