package com.qa.rag.api;

import com.qa.rag.config.ConfigReader;
import io.restassured.RestAssured;
import io.restassured.response.Response;

import java.util.List;
import java.util.Map;

/**
 * Confirmed live quirks baked into this client's method shapes:
 *
 * - Uploading a document (uploadDocument) only STAGES it -- it is not
 *   queryable via chat/vector-search until embedDocuments makes a separate
 *   update-embeddings call with the document's own `location`.
 * - Workspace membership management (setWorkspaceMembers) and workspace
 *   deletion (deleteWorkspace) live on JWT-authenticated admin routes
 *   (/api/admin/...), NOT the apiKey-authenticated /api/v1/... surface --
 *   the v1 API key has full system-wide access regardless of workspace
 *   membership, so permission-BOUNDARY assertions must go through a real
 *   per-user JWT (loginAs), not the admin key.
 * - Chat correctness assertions in this suite always go through chat()
 *   (the plain /v1/workspace/:slug/chat endpoint), never the UI's
 *   thread-based agentic chat -- confirmed live, the UI path can
 *   non-deterministically invoke tools instead of just answering from
 *   retrieved context, where this endpoint reliably does not.
 */
public class AnythingLLMApiClient {

    private final String baseUrl;
    private final String apiKey;
    private String adminToken;

    public AnythingLLMApiClient() {
        this.baseUrl = ConfigReader.baseUrl();
        this.apiKey = ConfigReader.adminApiKey();
        this.adminToken = loginAs(ConfigReader.adminUsername(), ConfigReader.adminPassword()).token;
    }

    public static class LoginResult {
        public final String token;
        public final int userId;
        public final List<String> permissions;

        LoginResult(String token, int userId, List<String> permissions) {
            this.token = token;
            this.userId = userId;
            this.permissions = permissions;
        }
    }

    public static class User {
        public final int id;
        public final String username;

        User(int id, String username) {
            this.id = id;
            this.username = username;
        }
    }

    public static class Workspace {
        public final int id;
        public final String slug;

        Workspace(int id, String slug) {
            this.id = id;
            this.slug = slug;
        }
    }

    public static class ChatResult {
        public final String answer;
        public final List<String> sourceTitles;

        ChatResult(String answer, List<String> sourceTitles) {
            this.answer = answer;
            this.sourceTitles = sourceTitles;
        }
    }

    public LoginResult loginAs(String username, String password) {
        Response res = RestAssured.given()
                .baseUri(baseUrl)
                .contentType("application/json")
                .body(Map.of("username", username, "password", password))
                .post("/api/request-token");

        boolean valid = Boolean.TRUE.equals(res.jsonPath().getBoolean("valid"));
        if (res.statusCode() != 200 || !valid) {
            throw new RuntimeException("Login failed for \"" + username + "\": " + res.getBody().asString());
        }
        String token = res.jsonPath().getString("token");
        int userId = res.jsonPath().getInt("user.id");
        List<String> permissions = res.jsonPath().getList("user.permissions", String.class);
        return new LoginResult(token, userId, permissions);
    }

    private Map<String, String> apiKeyAuth() {
        return Map.of("Authorization", "Bearer " + apiKey);
    }

    private Map<String, String> jwtAuth() {
        return Map.of("Authorization", "Bearer " + adminToken);
    }

    public User createUser(String username, String password, String role) {
        Response res = RestAssured.given()
                .baseUri(baseUrl)
                .headers(apiKeyAuth())
                .contentType("application/json")
                .body(Map.of("username", username, "password", password, "role", role))
                .post("/api/v1/admin/users/new");

        if (res.statusCode() != 200 || res.jsonPath().get("user") == null) {
            throw new RuntimeException("createUser failed: " + res.getBody().asString());
        }
        return new User(res.jsonPath().getInt("user.id"), res.jsonPath().getString("user.username"));
    }

    public void deleteUser(int userId) {
        RestAssured.given()
                .baseUri(baseUrl)
                .headers(apiKeyAuth())
                .delete("/api/v1/admin/users/" + userId);
    }

    public Workspace createWorkspace(String name) {
        Response res = RestAssured.given()
                .baseUri(baseUrl)
                .headers(apiKeyAuth())
                .contentType("application/json")
                .body(Map.of("name", name))
                .post("/api/v1/workspace/new");

        if (res.statusCode() != 200 || res.jsonPath().get("workspace") == null) {
            throw new RuntimeException("createWorkspace failed: " + res.getBody().asString());
        }
        return new Workspace(res.jsonPath().getInt("workspace.id"), res.jsonPath().getString("workspace.slug"));
    }

    public void deleteWorkspace(int workspaceId) {
        RestAssured.given()
                .baseUri(baseUrl)
                .headers(jwtAuth())
                .delete("/api/admin/workspaces/" + workspaceId);
    }

    public void setWorkspaceMembers(int workspaceId, List<Integer> userIds) {
        Response res = RestAssured.given()
                .baseUri(baseUrl)
                .headers(jwtAuth())
                .contentType("application/json")
                .body(Map.of("userIds", userIds))
                .post("/api/admin/workspaces/" + workspaceId + "/update-users");

        if (res.statusCode() != 200 || !Boolean.TRUE.equals(res.jsonPath().getBoolean("success"))) {
            throw new RuntimeException("setWorkspaceMembers failed: " + res.getBody().asString());
        }
    }

    /** Stages a document for a workspace. Does NOT embed it -- call embedDocuments afterward. */
    public String uploadDocument(String workspaceSlug, String fileName, String content) {
        Response res = RestAssured.given()
                .baseUri(baseUrl)
                .header("Authorization", "Bearer " + apiKey)
                .multiPart("file", fileName, content.getBytes(), "text/plain")
                .post("/api/v1/document/upload?addToWorkspaces=" + workspaceSlug);

        if (res.statusCode() != 200 || !Boolean.TRUE.equals(res.jsonPath().getBoolean("success"))) {
            throw new RuntimeException("uploadDocument failed: " + res.getBody().asString());
        }
        return res.jsonPath().getString("documents[0].location");
    }

    public void embedDocuments(String workspaceSlug, List<String> locations) {
        Response res = RestAssured.given()
                .baseUri(baseUrl)
                .headers(apiKeyAuth())
                .contentType("application/json")
                .body(Map.of("adds", locations))
                .post("/api/v1/workspace/" + workspaceSlug + "/update-embeddings");

        if (res.statusCode() != 200) {
            throw new RuntimeException("embedDocuments failed: " + res.getBody().asString());
        }
    }

    public void removeDocuments(String workspaceSlug, List<String> locations) {
        Response res = RestAssured.given()
                .baseUri(baseUrl)
                .headers(apiKeyAuth())
                .contentType("application/json")
                .body(Map.of("deletes", locations))
                .post("/api/v1/workspace/" + workspaceSlug + "/update-embeddings");

        if (res.statusCode() != 200) {
            throw new RuntimeException("removeDocuments failed: " + res.getBody().asString());
        }
    }

    public List<Map<String, Object>> vectorSearch(String workspaceSlug, String query) {
        Response res = RestAssured.given()
                .baseUri(baseUrl)
                .headers(apiKeyAuth())
                .contentType("application/json")
                .body(Map.of("query", query, "topN", 4))
                .post("/api/v1/workspace/" + workspaceSlug + "/vector-search");

        List<Map<String, Object>> results = res.jsonPath().getList("results");
        return results != null ? results : List.of();
    }

    /** The deterministic, non-agentic chat endpoint -- see class-level comment. */
    public ChatResult chat(String workspaceSlug, String message) {
        Response res = RestAssured.given()
                .baseUri(baseUrl)
                .headers(apiKeyAuth())
                .contentType("application/json")
                .body(Map.of("message", message, "mode", "chat"))
                .post("/api/v1/workspace/" + workspaceSlug + "/chat");

        if (res.statusCode() != 200) {
            throw new RuntimeException("chat failed: " + res.getBody().asString());
        }
        String rawAnswer = res.jsonPath().getString("textResponse");
        String answer = rawAnswer == null ? "" : rawAnswer;
        int thinkEnd = answer.indexOf("</think>");
        if (thinkEnd != -1) {
            answer = answer.substring(thinkEnd + "</think>".length()).trim();
        }
        List<String> sourceTitles = res.jsonPath().getList("sources.title", String.class);
        return new ChatResult(answer, sourceTitles != null ? sourceTitles : List.of());
    }

    public List<Map<String, Object>> listWorkspacesVisibleTo(String userToken) {
        Response res = RestAssured.given()
                .baseUri(baseUrl)
                .header("Authorization", "Bearer " + userToken)
                .get("/api/workspaces");

        List<Map<String, Object>> workspaces = res.jsonPath().getList("workspaces");
        return workspaces != null ? workspaces : List.of();
    }
}
