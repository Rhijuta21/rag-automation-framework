package com.qa.rag.config;

import java.io.IOException;
import java.io.InputStream;
import java.util.Properties;

/**
 * Loads src/test/resources/config.properties once per JVM. Any property can
 * be overridden at run time with a matching -D system property (e.g.
 * -Dbase.url=http://staging:3001), which CI uses to point at different
 * environments without touching the file.
 */
public final class ConfigReader {

    private static final Properties PROPERTIES = new Properties();

    static {
        try (InputStream in = ConfigReader.class.getClassLoader()
                .getResourceAsStream("config.properties")) {
            if (in == null) {
                throw new IllegalStateException("config.properties not found on classpath");
            }
            PROPERTIES.load(in);
        } catch (IOException e) {
            throw new IllegalStateException("Failed to load config.properties", e);
        }
    }

    private ConfigReader() {}

    public static String get(String key) {
        String override = System.getProperty(key);

        return override != null ? override : PROPERTIES.getProperty(key);
    }

    public static String get(String key, String defaultValue) {
        String value = get(key);

        return value != null ? value : defaultValue;
    }

    public static int getInt(String key) {
        return Integer.parseInt(get(key));
    }

    public static boolean getBoolean(String key) {
        return Boolean.parseBoolean(get(key));
    }

    public static String baseUrl() {
        String env = System.getenv("ANYTHINGLLM_BASE_URL");
        return env != null ? env : get("base.url");
    }

    public static String adminUsername() {
        return get("admin.username");
    }

    public static String adminPassword() {
        String env = System.getenv("ANYTHINGLLM_ADMIN_PASSWORD");
        return env != null ? env : get("admin.password");
    }

    /**
     * `setup-anythingllm`'s composite action exports a freshly-issued key
     * into $GITHUB_ENV for every CI run (a new container means a new key,
     * not the one checked into config.properties for local dev convenience)
     * -- mirrors the Playwright stack's identical ANYTHINGLLM_ADMIN_API_KEY
     * env-var fallback in fixtures/config.ts, so both stacks pick up the
     * real per-run key the same way instead of silently using the stale
     * hardcoded default against a container that never issued it.
     */
    public static String adminApiKey() {
        String env = System.getenv("ANYTHINGLLM_ADMIN_API_KEY");
        return env != null ? env : get("admin.api.key");
    }

    public static String fixtureWorkspaceSlug() {
        return get("fixture.workspace.slug");
    }
}
