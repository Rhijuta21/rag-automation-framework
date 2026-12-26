package com.qa.rag.pages;

import com.qa.rag.config.ConfigReader;
import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;

import java.time.Duration;

public class LoginPage {

    private final WebDriver driver;

    public LoginPage(WebDriver driver) {
        this.driver = driver;
    }

    public void open() {
        driver.get(ConfigReader.baseUrl() + "/login");
        new WebDriverWait(driver, Duration.ofSeconds(15))
                .until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("input[name='username']")));
    }

    public void login(String username, String password) {
        driver.findElement(By.cssSelector("input[name='username']")).sendKeys(username);
        driver.findElement(By.cssSelector("input[name='password']")).sendKeys(password);
        driver.findElement(By.cssSelector("button[type='submit']")).click();
        dismissRecoveryCodesModalIfPresent();
        // Hash-route-free SPA navigation to "/" -- wait for a real post-login
        // signal (the workspace sidebar), not the URL alone.
        new WebDriverWait(driver, Duration.ofSeconds(15))
                .until(ExpectedConditions.presenceOfElementLocated(By.cssSelector("a[href^='/workspace/']")));
    }

    /**
     * Confirmed live: a brand-new user's FIRST successful login shows a
     * blocking "Recovery Codes" modal ("these recovery codes are only shown
     * once!") that otherwise covers the whole app -- the rest of the UI
     * (including the workspace sidebar) never becomes visible until it's
     * dismissed. Its one button toggles text/action: first click downloads
     * the codes ("Download"), which re-renders the SAME button as "Close"
     * for the second click that actually dismisses the modal.
     */
    private void dismissRecoveryCodesModalIfPresent() {
        By headingBy = By.xpath("//h3[normalize-space(.)='Recovery Codes']");
        try {
            new WebDriverWait(driver, Duration.ofSeconds(5))
                    .until(ExpectedConditions.presenceOfElementLocated(headingBy));
        } catch (Exception notPresent) {
            return;
        }

        // normalize-space(.) (the button's full string-value, including any
        // nested icon/span descendants) -- not normalize-space(text()),
        // which only considers DIRECT text child nodes and silently matches
        // nothing when the label is wrapped in a child element (confirmed
        // live: this button nests an icon alongside its label).
        By modalButtonBy = By.xpath("//button[normalize-space(.)='Download' or normalize-space(.)='Close']");
        for (int i = 0; i < 5; i++) {
            if (driver.findElements(headingBy).isEmpty()) return;
            driver.findElement(modalButtonBy).click();
            sleep(500);
        }
    }

    /** The login form always prefixes its own error paragraph with the literal text "Error: " (confirmed live: "Error: [001] Invalid login credentials."). */
    public boolean isErrorShown() {
        try {
            new WebDriverWait(driver, Duration.ofSeconds(10)).until(d ->
                    d.findElements(By.xpath("//*[starts-with(normalize-space(text()), 'Error:')]")).stream()
                            .anyMatch(WebElement::isDisplayed));
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void sleep(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
