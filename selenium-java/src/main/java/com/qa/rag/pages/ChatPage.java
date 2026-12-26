package com.qa.rag.pages;

import com.qa.rag.config.ConfigReader;
import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;

import java.time.Duration;
import java.util.regex.Pattern;

/**
 * Drives the real chat UI for INTERACTION (typing, sending, observing some
 * response eventually renders). Deliberately does NOT assert on exact
 * answer/citation correctness here -- confirmed live, the UI's thread-based
 * chat routes through AnythingLLM's agent/tool framework, which a tool-
 * capable model can non-deterministically divert away from just answering
 * from retrieved context. Deterministic answer/citation assertions in this
 * suite go through AnythingLLMApiClient.chat() instead, which was
 * confirmed live to never invoke tools.
 */
public class ChatPage {

    private final WebDriver driver;

    public ChatPage(WebDriver driver) {
        this.driver = driver;
    }

    public void open(String workspaceSlug) {
        driver.get(ConfigReader.baseUrl() + "/workspace/" + workspaceSlug);
        new WebDriverWait(driver, Duration.ofSeconds(15))
                .until(ExpectedConditions.visibilityOfElementLocated(By.id("primary-prompt-input")));
    }

    public void sendMessage(String message) {
        driver.findElement(By.id("primary-prompt-input")).sendKeys(message);
        driver.findElement(By.cssSelector("button[aria-label='Send prompt message to workspace']")).click();
    }

    /** Waits for the user's own just-sent message to render as a chat bubble -- confirms the send actually went through. */
    public void expectMessageEchoed(String message) {
        new WebDriverWait(driver, Duration.ofSeconds(15))
                .until(ExpectedConditions.presenceOfElementLocated(
                        By.xpath("//*[normalize-space(text())='" + message + "']")));
    }

    public void expectUploadedDocumentListed(String fileName) {
        new WebDriverWait(driver, Duration.ofSeconds(15))
                .until(ExpectedConditions.presenceOfElementLocated(
                        By.xpath("//*[contains(text(), '" + fileName + "')]")));
    }

    /** Attaches a file to the next chat message (confirmed live: this is a one-off chat context attachment, not a persisted workspace document -- see AnythingLLMApiClient for the real embedding pipeline). */
    public void attachFileToChat(String filePath) {
        driver.findElement(By.id("dnd-chat-file-uploader")).sendKeys(filePath);
    }

    public boolean isDocumentTextAbsent(String fileName) {
        return driver.findElements(By.xpath("//*[contains(text(), '" + fileName + "')]")).isEmpty();
    }

    /** The avatar button shows the logged-in user's own two-letter initials -- not a fixed selector, so matched structurally. */
    public void signOut() {
        WebElement avatar = driver.findElements(By.tagName("button")).stream()
                .filter(el -> Pattern.matches("^[a-zA-Z]{2}$", el.getText().trim()))
                .findFirst()
                .orElseThrow(() -> new org.openqa.selenium.NoSuchElementException("Avatar button not found"));
        avatar.click();

        new WebDriverWait(driver, Duration.ofSeconds(5))
                .until(ExpectedConditions.elementToBeClickable(By.xpath("//*[normalize-space(text())='Sign out']")))
                .click();

        new WebDriverWait(driver, Duration.ofSeconds(10))
                .until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("input[name='username']")));
    }
}
