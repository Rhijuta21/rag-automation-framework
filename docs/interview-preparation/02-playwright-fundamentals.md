# Playwright Fundamentals

Grounded in `playwright-typescript/` -- fixtures, page objects, and six
RAG workflows, plus `api-tests/`, a fully-parallel API-only Playwright
project with no browser involvement at all.

---

**Q1. Why does `LoginPage.login()` wait for `getByRole('heading', { name: 'Recovery Codes' })` rather than a generic "is anything blocking the page" check?**

Confirmed live: a brand-new user's FIRST successful login shows a
blocking "Recovery Codes" modal that otherwise covers the whole app --
but it only ever appears on that one first login, never again for the
same account. Waiting specifically for this heading (with a short
timeout, treated as "not present" on timeout rather than an error) lets
the method handle BOTH cases -- first login (modal present, dismiss it)
and every subsequent login (modal absent, proceed immediately) -- with
one method, rather than needing the caller to know in advance which case
applies.

**Q2. Describe the actual combined-label locator pattern used to dismiss that modal, and why a single locator for both states was necessary.**

`getByRole('button', { name: /^(Download|Close)$/ })` -- the modal's one
button relabels itself IN PLACE after the first click (confirmed live:
"Download" becomes "Close", same DOM element, same role), not two
separate buttons. A locator for only "Download" would stop matching
after the first click and throw on the second attempt; the combined
regex locator is re-evaluated fresh on each loop iteration, so it
correctly matches whichever label is currently showing.

**Q3. What specific test design decision does `AnythingLLMApiClient.chat()` encode, and why does the UI-driving `ChatPage` deliberately NOT assert on exact answer correctness?**

Confirmed live: the UI's thread-based chat routes through AnythingLLM's
agent/tool framework, and a tool-calling-capable model (the default
Qwen3-1.7B-GGUF) can non-deterministically choose to invoke a
"web-browsing" tool instead of just answering from already-correctly-
retrieved document context -- producing a wrong or "not available"
answer despite the retrieval itself working. The plain
`/v1/workspace/:slug/chat` API endpoint was confirmed, repeatedly, to
never invoke tools and to reliably return the right answer with the
right citation. `ChatPage` drives the real UI interaction (typing,
sending, confirming SOME response renders); every deterministic
citation/answer-correctness assertion in this suite goes through the API
client instead.

**Q4. Why does `workflow3.spec.ts`'s first test call `test.setTimeout(420_000)` explicitly, rather than relying on the global `playwright.config.ts` timeout alone?**

That one test makes TWO sequential `chat()` calls, and the model's own
generation time is confirmed to vary up to roughly 150 seconds per call
in the slow case -- two slow calls plus UI overhead can exceed even a
generous global timeout (240 seconds) that was itself already raised
once to account for this model's latency. Rather than raising the global
timeout again (which would slow down FAILURE detection for every other,
faster test in the suite), the one test that genuinely needs more time
gets it explicitly, keeping the global default tight for everything else.

**Q5. Why does `api-tests/playwright.config.ts` set `fullyParallel: true` while `playwright-typescript/playwright.config.ts` does not?**

Every API test creates its own independent user/workspace per test (no
shared UI state, no shared browser session) and makes pure REST calls --
there's no equivalent of the OTT project's Homestead-concurrency issue or
this project's single-threaded chat-generation concern, since API tests
largely don't call the slow `chat()` endpoint at all (only
`rest-chat.spec.ts` does, and even that doesn't share mutable state with
other tests). The UI workflow suite, by contrast, interacts with a single
shared browser/application session per test in ways that are safer run
sequentially.

**Q6. Describe the actual bug found in `document.upload` + `workspace.vectorSearch`'s relationship, and why `embedDocuments` has to be called as a genuinely separate step.**

Confirmed live: `POST /v1/document/upload?addToWorkspaces=<slug>` only
STAGES a document -- it does not embed it into the workspace's vector
store. A `vectorSearch` call immediately afterward returns zero results
with the literal message "No embeddings found for this workspace,"
regardless of how relevant the query is. Only a separate
`POST /v1/workspace/:slug/update-embeddings` call, passing the
document's own `location` field from the upload response, actually makes
it queryable -- `Workflow2`'s test proves both halves of this
independently (confirms zero results before, confirms results after).

**Q7. Why does `AnythingLLMApiClient.loginAs()` return `permissions` directly from the login response, rather than this project maintaining its own separate role-to-permission mapping?**

The real permissions array is server-authoritative and returned directly
in `/api/request-token`'s response body -- maintaining a separate,
hardcoded mapping in test code would risk drifting out of sync with
whatever the server actually enforces (e.g., if a future AnythingLLM
version added or removed a permission for a role). Reading the real
array means `Workflow4`'s Manager-permission assertions are checking
against the server's own ground truth, not a potentially-stale local
assumption about what a Manager "should" be able to do.

**Q8. What does `db-validation.spec.ts`'s chat-persistence test actually prove that a UI-level or even API-level-only test couldn't?**

It confirms the SERVER itself wrote the correct answer and citation into
its own permanent storage (`workspace_chats.response`, a JSON string),
not just that the API happened to return a correct-looking value in one
HTTP response. Querying the database directly, after the fact, with no
dependency on the original API response object, closes the gap between
"the server said X" and "the server actually persisted X" -- a
meaningful distinction if, for example, a bug caused the right answer to
be returned to the caller but a stale or truncated version to be saved.

**Q9. Why was the chat-persistence test's exact assertion (`parsedResponse.text` and `parsedResponse.sources`) confirmed via a live query before being written, rather than inferred from the Prisma schema alone?**

The Prisma schema only declares `response` as a `String` column -- it
says nothing about the JSON SHAPE actually written into that string.
Querying a real persisted row directly (after a real chat exchange)
revealed the actual keys: `text`, `sources`, `attachments`, `type`,
`metrics` -- confirmed live rather than guessed, which is also how an
initial assumption that the key might be named `textResponse` (matching
the API's own response field name) was caught and corrected before
being written into a test assertion.

**Q10. Describe the actual difference in how `workflow2.spec.ts` handles a Windows-specific file-lock failure, and why the fix makes cleanup non-fatal rather than fixing the root timing issue directly.**

Deleting a temp file immediately after `setInputFiles()` uploaded it
threw `EBUSY: resource busy or locked` on Windows -- confirmed live, the
browser process can hold the file handle open briefly after the upload
completes. Rather than chase the exact moment the OS releases the
handle (inherently timing-dependent and not worth over-engineering for a
one-off test fixture file), the fix adds a short wait and wraps the
delete in a try/catch that swallows a failure -- the test's actual
assertions don't depend on the temp file being deleted, only on the
upload/embedding pipeline it exercises, so failing the whole test over a
cosmetic cleanup step would be the wrong tradeoff.
