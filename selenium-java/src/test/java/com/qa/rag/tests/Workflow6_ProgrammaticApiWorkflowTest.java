package com.qa.rag.tests;

import com.qa.rag.api.AnythingLLMApiClient;
import com.qa.rag.base.BaseTest;
import com.qa.rag.testdata.AccountFactory;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.util.List;
import java.util.Map;

/**
 * Workflow 6 -- Programmatic API-Driven Workflow.
 *
 * The entire RAG pipeline -- create workspace, upload, embed, ask, verify
 * citation, clean up -- driven purely through /v1/* REST calls, no browser
 * at all. Validates the API surface independently of the frontend.
 */
public class Workflow6_ProgrammaticApiWorkflowTest extends BaseTest {

    @Test(description = "Create workspace, upload a document, embed it, and get a correctly cited answer, with no UI involved")
    public void fullPipelineViaApiOnly() {
        AnythingLLMApiClient admin = new AnythingLLMApiClient();
        AnythingLLMApiClient.Workspace workspace = admin.createWorkspace(AccountFactory.randomWorkspaceName());
        String docTitle = "vantage-robotics-" + System.currentTimeMillis() + ".txt";
        String docContent = "Vantage Robotics is a fictional agricultural robotics company founded in 2018. "
                + "Their main product, the VR-Harvester, can process 6 acres of crops per hour.";

        try {
            List<Map<String, Object>> beforeResults = admin.vectorSearch(workspace.slug, "VR-Harvester acres per hour");
            Assert.assertTrue(beforeResults.isEmpty());

            String location = admin.uploadDocument(workspace.slug, docTitle, docContent);
            admin.embedDocuments(workspace.slug, List.of(location));

            List<Map<String, Object>> searchResults = admin.vectorSearch(
                    workspace.slug, "How many acres per hour can the VR-Harvester process?");
            Assert.assertFalse(searchResults.isEmpty());

            AnythingLLMApiClient.ChatResult chatResult = admin.chat(
                    workspace.slug, "How many acres per hour can the VR-Harvester process?");
            Assert.assertTrue(chatResult.answer.contains("6"));
            Assert.assertTrue(chatResult.sourceTitles.contains(docTitle));
        } finally {
            admin.deleteWorkspace(workspace.id);
        }
    }
}
