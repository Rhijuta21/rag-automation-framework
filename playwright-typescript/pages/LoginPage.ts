import { Page, expect } from '@playwright/test';

export class LoginPage {
  constructor(private readonly page: Page) {}

  async open(): Promise<void> {
    await this.page.goto('/login');
    await expect(this.page.locator('input[name="username"]')).toBeVisible();
  }

  async login(username: string, password: string): Promise<void> {
    await this.page.fill('input[name="username"]', username);
    await this.page.fill('input[name="password"]', password);
    await this.page.click('button[type="submit"]');
    await this.dismissRecoveryCodesModalIfPresent();
    // Hash-route-free SPA navigation to "/" -- wait for a real post-login
    // signal (the workspace sidebar), not the URL alone.
    await expect(this.page.locator('a[href^="/workspace/"]').first()).toBeVisible({ timeout: 15_000 });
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
  private async dismissRecoveryCodesModalIfPresent(): Promise<void> {
    const heading = this.page.getByRole('heading', { name: 'Recovery Codes', exact: true });
    const appeared = await heading
      .waitFor({ state: 'visible', timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    if (!appeared) return;

    // The modal's one button relabels itself in place ("Download" -> "Close")
    // after the first click, rather than being two separate elements -- a
    // single combined-label locator re-evaluated on each attempt handles
    // both states without needing to know which one is currently showing.
    const modalButton = this.page.getByRole('button', { name: /^(Download|Close)$/ });
    for (let i = 0; i < 5; i++) {
      if (!(await heading.isVisible().catch(() => false))) return;
      await modalButton.click();
      await this.page.waitForTimeout(500);
    }
  }

  /** The login form always prefixes its own error paragraph with the literal text "Error: " (confirmed live: "Error: [001] Invalid login credentials."). Retries, since the error only renders after the login API call resolves. */
  async isErrorShown(): Promise<boolean> {
    return this.page
      .getByText(/^Error:/)
      .first()
      .waitFor({ state: 'visible', timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
  }
}
