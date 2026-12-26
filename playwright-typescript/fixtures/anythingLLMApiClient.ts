import { config } from './config';

/**
 * Confirmed live quirks baked into this client's method shapes:
 *
 * - Uploading a document (`uploadDocument`) only STAGES it -- it is not
 *   queryable via chat/vector-search until `embedDocuments` makes a
 *   separate `update-embeddings` call with the document's own `location`.
 * - Workspace membership management (`setWorkspaceMembers`) and workspace
 *   deletion (`deleteWorkspace`) live on JWT-authenticated admin routes
 *   (`/api/admin/...`), NOT the apiKey-authenticated `/api/v1/...` surface
 *   -- the v1 API key has full system-wide access regardless of workspace
 *   membership, so permission-BOUNDARY assertions must go through a real
 *   per-user JWT (`loginAs`), not the admin key.
 * - Chat correctness assertions in this suite always go through
 *   `chat()` (the plain `/v1/workspace/:slug/chat` endpoint), never the
 *   UI's thread-based agentic chat -- confirmed live, the UI path can
 *   non-deterministically invoke tools instead of just answering from
 *   retrieved context, where this endpoint reliably does not.
 */
export class AnythingLLMApiClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private adminToken: string;

  private constructor(baseUrl: string, apiKey: string, adminToken: string) {
    this.baseUrl = baseUrl;
    this.apiKey = apiKey;
    this.adminToken = adminToken;
  }

  static async forAdmin(): Promise<AnythingLLMApiClient> {
    const client = new AnythingLLMApiClient(config.baseUrl, config.adminApiKey, '');
    client.adminToken = await client.loginAsAdminJwt();
    return client;
  }

  private apiKeyHeaders(): Record<string, string> {
    return { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' };
  }

  private jwtHeaders(): Record<string, string> {
    return { Authorization: `Bearer ${this.adminToken}`, 'Content-Type': 'application/json' };
  }

  private async loginAsAdminJwt(): Promise<string> {
    const { token } = await this.loginAs(config.adminUsername, config.adminPassword);
    return token;
  }

  async loginAs(
    username: string,
    password: string,
  ): Promise<{ token: string; userId: number; permissions: string[] }> {
    const res = await fetch(`${this.baseUrl}/api/request-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const body = await res.json();
    if (!res.ok || !body.valid) {
      const err = new Error(`Login failed for "${username}": ${JSON.stringify(body)}`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    return { token: body.token, userId: body.user.id, permissions: body.user.permissions ?? [] };
  }

  async createUser(username: string, password: string, role: 'admin' | 'manager' | 'default' = 'default') {
    const res = await fetch(`${this.baseUrl}/api/v1/admin/users/new`, {
      method: 'POST',
      headers: this.apiKeyHeaders(),
      body: JSON.stringify({ username, password, role }),
    });
    const body = await res.json();
    if (!res.ok || !body.user) throw new Error(`createUser failed: ${JSON.stringify(body)}`);
    return body.user as { id: number; username: string; role: string };
  }

  async deleteUser(userId: number): Promise<void> {
    await fetch(`${this.baseUrl}/api/v1/admin/users/${userId}`, {
      method: 'DELETE',
      headers: this.apiKeyHeaders(),
    });
  }

  async createWorkspace(name: string) {
    const res = await fetch(`${this.baseUrl}/api/v1/workspace/new`, {
      method: 'POST',
      headers: this.apiKeyHeaders(),
      body: JSON.stringify({ name }),
    });
    const body = await res.json();
    if (!res.ok || !body.workspace) throw new Error(`createWorkspace failed: ${JSON.stringify(body)}`);
    return body.workspace as { id: number; slug: string; name: string };
  }

  async deleteWorkspace(workspaceId: number): Promise<void> {
    await fetch(`${this.baseUrl}/api/admin/workspaces/${workspaceId}`, {
      method: 'DELETE',
      headers: this.jwtHeaders(),
    });
  }

  async setWorkspaceMembers(workspaceId: number, userIds: number[]): Promise<void> {
    const res = await fetch(`${this.baseUrl}/api/admin/workspaces/${workspaceId}/update-users`, {
      method: 'POST',
      headers: this.jwtHeaders(),
      body: JSON.stringify({ userIds }),
    });
    const body = await res.json();
    if (!res.ok || !body.success) throw new Error(`setWorkspaceMembers failed: ${JSON.stringify(body)}`);
  }

  /** Stages a document for a workspace. Does NOT embed it -- call embedDocuments afterward. */
  async uploadDocument(workspaceSlug: string, fileName: string, content: string): Promise<{ location: string }> {
    const form = new FormData();
    form.append('file', new Blob([content], { type: 'text/plain' }), fileName);
    const res = await fetch(`${this.baseUrl}/api/v1/document/upload?addToWorkspaces=${workspaceSlug}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}` },
      body: form,
    });
    const body = await res.json();
    if (!res.ok || !body.success) throw new Error(`uploadDocument failed: ${JSON.stringify(body)}`);
    return { location: body.documents[0].location as string };
  }

  async embedDocuments(workspaceSlug: string, locations: string[]): Promise<void> {
    const res = await fetch(`${this.baseUrl}/api/v1/workspace/${workspaceSlug}/update-embeddings`, {
      method: 'POST',
      headers: this.apiKeyHeaders(),
      body: JSON.stringify({ adds: locations }),
    });
    if (!res.ok) throw new Error(`embedDocuments failed: ${res.status}`);
  }

  async removeDocuments(workspaceSlug: string, locations: string[]): Promise<void> {
    const res = await fetch(`${this.baseUrl}/api/v1/workspace/${workspaceSlug}/update-embeddings`, {
      method: 'POST',
      headers: this.apiKeyHeaders(),
      body: JSON.stringify({ deletes: locations }),
    });
    if (!res.ok) throw new Error(`removeDocuments failed: ${res.status}`);
  }

  async vectorSearch(workspaceSlug: string, query: string, topN = 4) {
    const res = await fetch(`${this.baseUrl}/api/v1/workspace/${workspaceSlug}/vector-search`, {
      method: 'POST',
      headers: this.apiKeyHeaders(),
      body: JSON.stringify({ query, topN }),
    });
    const body = await res.json();
    return (body.results ?? []) as Array<{ text: string; metadata: { title: string } }>;
  }

  /** The deterministic, non-agentic chat endpoint -- see class-level comment. */
  async chat(workspaceSlug: string, message: string) {
    const res = await fetch(`${this.baseUrl}/api/v1/workspace/${workspaceSlug}/chat`, {
      method: 'POST',
      headers: this.apiKeyHeaders(),
      body: JSON.stringify({ message, mode: 'chat' }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(`chat failed: ${JSON.stringify(body)}`);
    const rawAnswer = (body.textResponse ?? '') as string;
    return {
      answer: rawAnswer.split('</think>').pop()?.trim() ?? rawAnswer,
      sources: (body.sources ?? []) as Array<{ title: string }>,
    };
  }

  async listWorkspacesVisibleTo(userToken: string) {
    const res = await fetch(`${this.baseUrl}/api/workspaces`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    const body = await res.json();
    return (body.workspaces ?? []) as Array<{ slug: string; name: string }>;
  }
}
