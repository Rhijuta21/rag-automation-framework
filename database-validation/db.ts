import { execSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CONTAINER_NAME = process.env.ANYTHINGLLM_CONTAINER_NAME ?? 'rag-qa-anythingllm';
const CONTAINER_DB_PATH = '/app/server/storage/anythingllm.db';

/**
 * Copies a fresh snapshot of AnythingLLM's own SQLite file out of the
 * running container before every query -- no sqlite3 CLI and no JVM exist
 * inside this container (confirmed live, both "command not found"), so
 * querying happens on the HOST side against a copied file, the same
 * pattern used for the OTT project's Jellyfin database. The -wal/-shm
 * sidecar files are copied too (best-effort, `|| true`) in case WAL mode
 * is active at the moment of the snapshot.
 */
function freshSnapshotPath(): string {
  const snapshotPath = path.join(tmpdir(), 'anythingllm-snapshot.db');
  execSync(`docker cp ${CONTAINER_NAME}:${CONTAINER_DB_PATH} "${snapshotPath}"`);
  try {
    execSync(`docker cp ${CONTAINER_NAME}:${CONTAINER_DB_PATH}-wal "${snapshotPath}-wal"`, { stdio: 'pipe' });
    execSync(`docker cp ${CONTAINER_NAME}:${CONTAINER_DB_PATH}-shm "${snapshotPath}-shm"`, { stdio: 'pipe' });
  } catch {
    // No WAL sidecar files at snapshot time -- not an error.
  }
  return snapshotPath;
}

export function query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
  const db = new DatabaseSync(freshSnapshotPath(), { readOnly: true });
  try {
    return db.prepare(sql).all(...(params as never[])) as T[];
  } finally {
    db.close();
  }
}

export function userExists(username: string): boolean {
  return query('SELECT id FROM users WHERE username = ?', [username]).length > 0;
}

export function getUserRole(username: string): string | null {
  const rows = query<{ role: string }>('SELECT role FROM users WHERE username = ?', [username]);
  return rows[0]?.role ?? null;
}

export function workspaceExists(slug: string): boolean {
  return query('SELECT id FROM workspaces WHERE slug = ?', [slug]).length > 0;
}

export function getWorkspaceMemberUsernames(slug: string): string[] {
  const rows = query<{ username: string }>(
    `SELECT u.username AS username
     FROM workspace_users wu
     JOIN users u ON u.id = wu.user_id
     JOIN workspaces w ON w.id = wu.workspace_id
     WHERE w.slug = ?`,
    [slug],
  );
  return rows.map((r) => r.username);
}

export function getWorkspaceDocumentCount(slug: string): number {
  const rows = query<{ count: number }>(
    `SELECT COUNT(*) AS count
     FROM workspace_documents wd
     JOIN workspaces w ON w.id = wd.workspaceId
     WHERE w.slug = ?`,
    [slug],
  );
  return rows[0]?.count ?? 0;
}

export type PersistedChat = { prompt: string; response: string };

/** The most recent real chat exchange persisted for a workspace -- `response` is a JSON string AnythingLLM itself writes, containing the text answer and its sources array. */
export function getLastChatForWorkspace(slug: string): PersistedChat | null {
  const rows = query<PersistedChat>(
    `SELECT wc.prompt AS prompt, wc.response AS response
     FROM workspace_chats wc
     JOIN workspaces w ON w.id = wc.workspaceId
     WHERE w.slug = ?
     ORDER BY wc.id DESC
     LIMIT 1`,
    [slug],
  );
  return rows[0] ?? null;
}
