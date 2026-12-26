package com.qa.rag.tests;

import com.qa.rag.api.AnythingLLMApiClient;
import com.qa.rag.base.BaseTest;
import com.qa.rag.config.ConfigReader;
import com.qa.rag.pages.ChatPage;
import com.qa.rag.pages.LoginPage;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.util.List;
import java.util.Map;

/**
 * Workflow 3 -- Chat Q&A with Citation Verification.
 *
 * Uses the pre-embedded fixture workspace (two independent documents,
 * provisioned by docker/provision-anythingllm.mjs) to prove the RAG
 * pipeline answers correctly AND cites the right source -- not just that
 * SOME plausible-sounding text comes back. The UI half of this test
 * exercises the real chat interaction; the correctness assertion itself
 * goes through the deterministic, non-agentic API endpoint.
 */
public class Workflow3_ChatCitationVerificationTest extends BaseTest {

    @Test(description = "A question about one fixture document returns the correct answer and cites only that document")
    public void questionAboutOneFixtureReturnsCorrectAnswerAndCitation() {
        AnythingLLMApiClient admin = new AnythingLLMApiClient();

        LoginPage loginPage = new LoginPage(driver());
        loginPage.open();
        loginPage.login(ConfigReader.adminUsername(), ConfigReader.adminPassword());

        ChatPage chatPage = new ChatPage(driver());
        chatPage.open(ConfigReader.fixtureWorkspaceSlug());
        chatPage.sendMessage("Hello, this is a UI interaction smoke check.");
        chatPage.expectMessageEchoed("Hello, this is a UI interaction smoke check.");

        AnythingLLMApiClient.ChatResult zenithResult = admin.chat(
                ConfigReader.fixtureWorkspaceSlug(), "How much weight can the ZR-9000 lift?");
        Assert.assertTrue(zenithResult.answer.contains("2,000"));
        Assert.assertTrue(zenithResult.sourceTitles.contains("zenith-robotics.txt"));
        Assert.assertFalse(zenithResult.sourceTitles.contains("lumen-foods.txt"));

        AnythingLLMApiClient.ChatResult lumenResult = admin.chat(
                ConfigReader.fixtureWorkspaceSlug(), "What was Lumen Foods revenue growth?");
        Assert.assertTrue(lumenResult.answer.contains("18"));
        Assert.assertTrue(lumenResult.sourceTitles.contains("lumen-foods.txt"));
        Assert.assertFalse(lumenResult.sourceTitles.contains("zenith-robotics.txt"));
    }

    @Test(description = "A genuinely irrelevant query retrieves no fixture document (similarity threshold filters it out)")
    public void irrelevantQueryRetrievesNoFixtureDocument() {
        AnythingLLMApiClient admin = new AnythingLLMApiClient();

        List<Map<String, Object>> results = admin.vectorSearch(
                ConfigReader.fixtureWorkspaceSlug(), "What is the capital city of a country called Freedonia?");
        Assert.assertTrue(results.isEmpty(), "Expected zero results for a genuinely irrelevant query");
    }
}
