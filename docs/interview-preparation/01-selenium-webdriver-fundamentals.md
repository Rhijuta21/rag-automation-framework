# Selenium WebDriver Fundamentals

Grounded in `selenium-java/` -- a Page Object Model framework driving six
RAG application workflows against a real, self-hosted AnythingLLM
instance with a locally-running LLM.

---

**Q1. This project found a genuine bug in its own XPath selectors for a login modal's button, where the identical interaction worked fine in Playwright. What was the actual mechanism?**

The modal's button nests its label inside a child element alongside an
icon (confirmed by reading the rendered markup), so an XPath predicate
like `//button[normalize-space(text())='Download']` silently matches
NOTHING -- `text()` only selects DIRECT text-node children of the
element, not descendant text inside a nested `<span>`. Playwright's
`getByRole('button', { name: 'Download' })` uses the full accessible-
name computation (which aggregates ALL descendant text), which is why
the identical interaction worked there without this bug. The fix was
switching the XPath predicate to `normalize-space(.)` -- the element's
full string-value, including descendants -- not `normalize-space(text())`.

**Q2. Describe the actual first-login flow this project automates, and the specific blocking modal it has to dismiss that only appears ONCE per user.**

A brand-new user's first successful login triggers a "Recovery Codes"
modal ("these recovery codes are only shown once!") that covers the
whole app until dismissed -- confirmed live, the workspace sidebar never
renders underneath it. Its single button relabels itself in place
("Download" then "Close") rather than being two separate elements, so
the dismissal logic re-locates the button by a combined predicate
(`normalize-space(.)='Download' or normalize-space(.)='Close'`) and
clicks whatever it's currently labelled, up to five times, checking
after each click whether the modal's own heading has disappeared.

**Q3. Why does `LoginPage.isErrorShown()` check for text literally starting with "Error: " rather than matching specific wrong-password wording?**

Confirmed live by reading the actual rendered error ("Error: [001]
Invalid login credentials.") and the frontend source
(`{error && <p>Error: {error}</p>}`): the login form always prefixes its
own error paragraph with the literal string "Error: ", regardless of
which specific failure produced it. Matching on that stable prefix
rather than guessing at exact wording means the check doesn't need to be
updated if the underlying message text changes, and doesn't risk a false
negative from assuming different wording than what the app actually
renders.

**Q4. What race condition did `isErrorShown()` originally have, and what's the general lesson about one-shot visibility checks versus explicit waits?**

The first version called `isDisplayed()`/`isVisible()` immediately after
clicking Login, with no wait at all for the server round-trip. The error
paragraph genuinely isn't in the DOM yet at that instant -- it renders
only after the `/api/request-token` call resolves. The fix wraps the
check in a `WebDriverWait` that polls until the condition is true or a
real timeout elapses, rather than checking once and concluding "not
shown" from a check that ran before the thing it's checking for had any
chance to exist.

**Q5. Why do this project's chat-latency-dependent tests need deliberately long waits, and what's the actual confirmed range of variance?**

The built-in Lemonade LLM engine runs real CPU-bound generation, and its
duration is genuinely unpredictable -- confirmed live across repeated
single calls: as fast as ~30 seconds, as slow as ~150 seconds for the
exact same type of question. A test asserting on chat output needs a
wait budget sized for the slow case, not the typical case, or it
produces exactly the kind of "looks flaky" failure this project's AI
failure-triage tool is meant to help a human distinguish from a genuine
regression.

**Q6. What does `DbHelper.query()` actually do, and why does this project copy the SQLite file out of the container rather than querying it in place?**

It shells out via `ProcessBuilder` to `docker cp` the running
container's own `anythingllm.db` file (plus `-wal`/`-shm` sidecar files,
best-effort) to a host temp path, then queries that LOCAL copy via
`sqlite-jdbc` -- confirmed live, the container has no JVM and no
`sqlite3` CLI at all, so there's no way to query the database from
inside it directly; querying a fresh snapshot on the host is the only
option that works consistently across environments.

**Q7. Why does `AnythingLLMApiClient`'s constructor eagerly log in as admin and store a JWT, in addition to the API key it's constructed with?**

Two genuinely different authentication mechanisms are needed for
different endpoints -- confirmed live: `/api/v1/*` routes accept the
static API key, but workspace-membership management
(`/api/admin/workspaces/:id/update-users`) and workspace deletion
(`/api/admin/workspaces/:id`) are JWT-session-authenticated routes that
reject the API key outright. Logging in once at construction time and
caching the admin JWT means every method on the client can use whichever
auth scheme its specific endpoint actually requires, without the test
code needing to know or care about that distinction.

**Q8. Describe the actual difference this project confirmed between a Default user's and a Manager's real permission set, and how was it verified rather than assumed?**

Confirmed live by creating one of each role and comparing their real
`/api/request-token` login responses directly: a Manager's permissions
array includes `documents.manage` and `workspaces.members` but
specifically does NOT include `aiProviders.manage` or `apiKeys.manage`
-- the exact boundary ("manages content, not LLM/vector-DB settings")
the project's own Phase 1 proposal called for, verified against the real
server rather than assumed from documentation.

**Q9. Why does `BaseTest` capture a screenshot only on `ITestResult.FAILURE`, and why does this matter specifically for this project's slow, LLM-latency-sensitive tests?**

Capturing on every run would add disk I/O overhead to tests that already
take 30+ seconds for reasons unrelated to the screenshot; a screenshot is
only diagnostically useful at the exact moment something went wrong. This
matters more than usual here because a failure's actual cause is often
NOT visible in a screenshot at all (the model simply took too long, or
returned a different but still plausible answer) -- the screenshot is
one input among several (also: the AI failure analyzer's heuristic
categorization, the raw error text) rather than the primary diagnostic
tool it might be in a more traditionally-timed UI test suite.

**Q10. What's the actual, confirmed reason this project's Selenium stack needs no special handling for the model's `<think>...</think>` reasoning output, while the API client does?**

The UI never surfaces the raw `<think>` block directly as visible chat
text -- confirmed live, the web client renders it as a collapsible
"Thought for Xs" indicator, with only the final answer shown as the
actual message bubble. The raw API response (`textResponse` field),
however, DOES include the literal `<think>...</think>` wrapper
concatenated with the real answer -- `AnythingLLMApiClient.chat()`
strips everything up to and including `</think>` before returning the
answer, specifically because the API's raw text includes content the UI
never shows a user directly.
