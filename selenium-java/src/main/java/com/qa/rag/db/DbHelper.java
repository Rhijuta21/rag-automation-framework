package com.qa.rag.db;

import java.io.IOException;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

/**
 * Copies a fresh snapshot of AnythingLLM's own SQLite file out of the
 * running container before every query -- no sqlite3 CLI and no JVM exist
 * inside this container (confirmed live, both "command not found"), so
 * querying happens on the HOST side against a copied file, the same
 * pattern used for the OTT project's Jellyfin database and this project's
 * own TypeScript db.ts.
 */
public final class DbHelper {

    private static final String CONTAINER_NAME =
            System.getenv().getOrDefault("ANYTHINGLLM_CONTAINER_NAME", "rag-qa-anythingllm");
    private static final String CONTAINER_DB_PATH = "/app/server/storage/anythingllm.db";

    private DbHelper() {}

    private static String freshSnapshotPath() {
        try {
            String snapshotPath = System.getProperty("java.io.tmpdir") + "/anythingllm-snapshot.db";
            new ProcessBuilder("docker", "cp", CONTAINER_NAME + ":" + CONTAINER_DB_PATH, snapshotPath)
                    .inheritIO().start().waitFor();
            // Best-effort -- no WAL sidecar files at snapshot time isn't an error.
            new ProcessBuilder("docker", "cp", CONTAINER_NAME + ":" + CONTAINER_DB_PATH + "-wal", snapshotPath + "-wal")
                    .start().waitFor();
            new ProcessBuilder("docker", "cp", CONTAINER_NAME + ":" + CONTAINER_DB_PATH + "-shm", snapshotPath + "-shm")
                    .start().waitFor();
            return snapshotPath;
        } catch (IOException | InterruptedException e) {
            throw new RuntimeException("Failed to snapshot AnythingLLM's SQLite file", e);
        }
    }

    public static List<java.util.Map<String, Object>> query(String sql) {
        String snapshotPath = freshSnapshotPath();
        List<java.util.Map<String, Object>> rows = new ArrayList<>();
        try (Connection conn = DriverManager.getConnection("jdbc:sqlite:" + snapshotPath);
             Statement stmt = conn.createStatement();
             ResultSet rs = stmt.executeQuery(sql)) {
            int columnCount = rs.getMetaData().getColumnCount();
            while (rs.next()) {
                java.util.Map<String, Object> row = new java.util.LinkedHashMap<>();
                for (int i = 1; i <= columnCount; i++) {
                    row.put(rs.getMetaData().getColumnName(i), rs.getObject(i));
                }
                rows.add(row);
            }
        } catch (SQLException e) {
            throw new RuntimeException("Query failed: " + sql, e);
        }
        return rows;
    }

    public static boolean userExists(String username) {
        return !query("SELECT id FROM users WHERE username = '" + escape(username) + "'").isEmpty();
    }

    public static String getUserRole(String username) {
        List<java.util.Map<String, Object>> rows = query("SELECT role FROM users WHERE username = '" + escape(username) + "'");
        return rows.isEmpty() ? null : (String) rows.get(0).get("role");
    }

    public static boolean workspaceExists(String slug) {
        return !query("SELECT id FROM workspaces WHERE slug = '" + escape(slug) + "'").isEmpty();
    }

    public static List<String> getWorkspaceMemberUsernames(String slug) {
        List<java.util.Map<String, Object>> rows = query(
                "SELECT u.username AS username FROM workspace_users wu " +
                        "JOIN users u ON u.id = wu.user_id " +
                        "JOIN workspaces w ON w.id = wu.workspace_id " +
                        "WHERE w.slug = '" + escape(slug) + "'");
        List<String> usernames = new ArrayList<>();
        for (java.util.Map<String, Object> row : rows) usernames.add((String) row.get("username"));
        return usernames;
    }

    public static int getWorkspaceDocumentCount(String slug) {
        List<java.util.Map<String, Object>> rows = query(
                "SELECT COUNT(*) AS count FROM workspace_documents wd " +
                        "JOIN workspaces w ON w.id = wd.workspaceId " +
                        "WHERE w.slug = '" + escape(slug) + "'");
        return rows.isEmpty() ? 0 : ((Number) rows.get(0).get("count")).intValue();
    }

    public static class PersistedChat {
        public final String prompt;
        public final String response;

        PersistedChat(String prompt, String response) {
            this.prompt = prompt;
            this.response = response;
        }
    }

    /** The most recent real chat exchange persisted for a workspace -- `response` is a JSON string AnythingLLM itself writes, containing the text answer and its sources array. */
    public static PersistedChat getLastChatForWorkspace(String slug) {
        List<java.util.Map<String, Object>> rows = query(
                "SELECT wc.prompt AS prompt, wc.response AS response FROM workspace_chats wc " +
                        "JOIN workspaces w ON w.id = wc.workspaceId " +
                        "WHERE w.slug = '" + escape(slug) + "' " +
                        "ORDER BY wc.id DESC LIMIT 1");
        if (rows.isEmpty()) return null;
        return new PersistedChat((String) rows.get(0).get("prompt"), (String) rows.get(0).get("response"));
    }

    private static String escape(String value) {
        return value.replace("'", "''");
    }
}
