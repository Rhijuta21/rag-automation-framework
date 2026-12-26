import { Page, expect } from '@playwright/test';

/**
 * Drives the real chat UI for INTERACTION (typing, sending, observing some
 * response eventually renders). Deliberately does NOT assert on exact
 * answer/citation correctness here -- confirmed live, the UI's thread-based
 * chat routes through AnythingLLM's agent/tool framework, which a tool-
 * capable model can non-deterministically divert away from just answering
 * from retrieved context (see docker/provision-anythingllm.mjs's
 * ensureAgentSkillsDisabled comment for the full story). Deterministic
 * answer/citation assertions in this suite go through
 * AnythingLLMApiClient.chat() instead, which was confirmed live to never
 * invoke tools.
 */
export class ChatPage {
  constructor(private readonly page: Page) {}

  async open(workspaceSlug: string): Promise<void> {
    await this.page.goto(`/workspace/${workspaceSlug}`);
    await expect(this.page.locator('#primary-prompt-input')).toBeVisible({ timeout: 15_000 });
  }

  async sendMessage(message: string): Promise<void> {
    await this.page.fill('#primary-prompt-input', message);
    await this.page.click('button[aria-label="Send prompt message to workspace"]');
  }

  /** Waits for the user's own just-sent message to render as a chat bubble -- confirms the send actually went through. */
  async expectMessageEchoed(message: string): Promise<void> {
    await expect(this.page.getByText(message, { exact: true })).toBeVisible({ timeout: 15_000 });
  }

  async expectUploadedDocumentListed(fileName: string): Promise<void> {
    await expect(this.page.getByText(fileName)).toBeVisible({ timeout: 15_000 });
  }

  /** Attaches a file to the next chat message (confirmed live: this is a one-off chat context attachment, not a persisted workspace document -- see AnythingLLMApiClient for the real embedding pipeline). */
  async attachFileToChat(filePath: string): Promise<void> {
    await this.page.setInputFiles('#dnd-chat-file-uploader', filePath);
  }

  /** The avatar button shows the logged-in user's own two-letter initials -- not a fixed selector, so matched structurally. */
  async signOut(): Promise<void> {
    await this.page.locator('button').filter({ hasText: /^[a-z]{2}$/i }).first().click();
    await this.page.getByText('Sign out', { exact: true }).click();
    await expect(this.page.locator('input[name="username"]')).toBeVisible({ timeout: 10_000 });
  }
}
