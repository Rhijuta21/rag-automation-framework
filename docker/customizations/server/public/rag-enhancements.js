/* AnythingLLM -- additive UI enhancement: export the current conversation
   as Markdown. Uses the app's own session-authenticated REST API
   (GET /api/workspace/:slug/chats) rather than scraping the chat DOM --
   AnythingLLM's message bubbles have no stable id/data-attribute, only
   plain Tailwind utility classes that could change on any rebuild, while
   the API route and its {history:[{role,content}]} shape are the same
   contract the app's own UI is built on. Pure front-end, read-only,
   degrades silently if the slug or session token aren't available. */
(function () {
  "use strict";

  function workspaceSlugFromPath() {
    const m = location.pathname.match(/^\/workspace\/([^/]+)/);
    return m ? m[1] : null;
  }

  function authToken() {
    return localStorage.getItem("anythingllm_authToken");
  }

  function toMarkdown(slug, history) {
    const lines = [`# AnythingLLM conversation export -- ${slug}`, ""];
    (history || []).forEach(function (entry) {
      const role = entry.role === "assistant" ? "Assistant" : "User";
      lines.push("**" + role + ":**", "", entry.content || "", "");
    });
    return lines.join("\n");
  }

  async function exportChat() {
    const slug = workspaceSlugFromPath();
    const token = authToken();
    if (!slug || !token) return;

    var btn = document.getElementById("rag-export-btn");
    if (btn) btn.textContent = "Exporting...";

    try {
      var res = await fetch("/api/workspace/" + encodeURIComponent(slug) + "/chats", {
        headers: { Authorization: "Bearer " + token },
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      var body = await res.json();
      var md = toMarkdown(slug, body.history);
      var blob = new Blob([md], { type: "text/markdown;charset=utf-8;" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = slug + "-conversation.md";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error("[rag-enhancements] export failed:", e);
    } finally {
      if (btn) btn.textContent = "Export chat";
    }
  }

  function ensureButton() {
    var slug = workspaceSlugFromPath();
    var existing = document.getElementById("rag-export-btn");
    if (!slug) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;

    var button = document.createElement("button");
    button.id = "rag-export-btn";
    button.type = "button";
    button.textContent = "Export chat";
    button.title = "Export this conversation as Markdown";
    Object.assign(button.style, {
      position: "fixed",
      bottom: "20px",
      right: "20px",
      zIndex: 9999,
      padding: "10px 16px",
      borderRadius: "999px",
      border: "1px solid rgba(45, 212, 191, 0.5)",
      background: "#14b8a6",
      color: "#06201c",
      fontWeight: "600",
      fontSize: "13px",
      fontFamily: "inherit",
      cursor: "pointer",
      boxShadow: "0 4px 14px rgba(0, 0, 0, 0.35)",
    });
    button.addEventListener("click", exportChat);
    document.body.appendChild(button);
  }

  // AnythingLLM is a client-routed SPA -- URL changes don't reload the
  // page, so a lightweight poll is simpler and more robust here than
  // patching history.pushState or wiring a MutationObserver.
  setInterval(ensureButton, 1000);
  document.addEventListener("DOMContentLoaded", ensureButton);
})();
