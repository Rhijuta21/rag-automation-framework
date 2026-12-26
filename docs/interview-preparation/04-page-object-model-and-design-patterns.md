# Page Object Model & Design Patterns

Grounded in `pages/` (both stacks) and the shared `AnythingLLMApiClient`
both the Playwright and Selenium stacks build their test logic on top of.

---

**Q1. Why does `ChatPage` deliberately NOT expose a method asserting on exact chat answer correctness, when `LoginPage` DOES expose `isErrorShown()` for exact error-text matching?**

Confirmed live: the UI's thread-based chat can non-deterministically
invoke a tool instead of answering from retrieved context, while the
login form's error rendering has no equivalent non-determinism -- it's a
plain client-side response to a deterministic server status code. The
page object design reflects this directly: `isErrorShown()` is a correct
and reliable thing to assert on through the UI; exact chat correctness
is not, so that assertion is deliberately pushed to
`AnythingLLMApiClient.chat()` instead, which bypasses the agentic
framework entirely.

**Q2. Describe the design of `AnythingLLMApiClient`'s dual authentication (API key + cached admin JWT), and why a single auth mechanism wasn't sufficient.**

Confirmed live: `/api/v1/*` routes (workspace creation, chat, document
upload) accept the static API key, but workspace-membership management
and workspace deletion live on `/api/admin/*` JWT-session routes that
reject the API key outright with a 403. The client's constructor logs in
once and caches the resulting JWT alongside the configured API key, so
every method can use whichever credential its specific endpoint actually
requires -- callers never need to know or manage this distinction
themselves.

**Q3. Why does `embedDocuments()` exist as a method genuinely separate from `uploadDocument()`, rather than `uploadDocument()` embedding automatically?**

This mirrors a REAL two-step behavior confirmed live in AnythingLLM
itself: uploading a document only stages it; a separate
`update-embeddings` API call is what actually performs embedding into
the workspace's vector store. Having the client expose these as two
distinct methods -- rather than silently chaining them inside a single
`uploadDocument()` call -- is deliberate: `Workflow2`'s test needs to
assert on the UN-embedded intermediate state (zero vector-search
results) specifically, which would be impossible to express if the
client hid that step.

**Q4. What design boundary does `listWorkspacesVisibleTo(userToken)` encode, and why does it take a raw per-user token rather than being a method on a per-user client instance?**

It calls `GET /api/workspaces` (JWT-authenticated, not the admin API
key) with whatever token is passed in -- deliberately NOT tied to the
admin client's own cached JWT. This lets `Workflow4`'s permission-
boundary test call `admin.loginAs(otherUser)` to get a genuinely
different user's token, then check what THAT specific session can see,
using the same client instance rather than needing to construct a
separate, parallel "user client" type just to make one permission check.

**Q5. Why does `ChatPage.attachFileToChat()` use `setInputFiles()` directly on a hidden file input (`#dnd-chat-file-uploader`) rather than clicking a visible "Attach a file" button first?**

Confirmed live: clicking the visible "Attach a file to this chat" button
and typing into the resulting native file-picker dialog isn't reliably
automatable (native OS dialogs aren't part of the page DOM Playwright/
Selenium can interact with). `setInputFiles()`/`sendKeys()` directly on
the underlying `<input type="file">` element bypasses the native dialog
entirely while triggering the exact same upload handler -- a standard,
reliable pattern for file-upload testing, confirmed to work by checking
the resulting "Added as context!" chip actually appears afterward.

**Q6. Describe the actual boundary between what `ChatPage` owns and what a test file owns, using `Workflow5`'s document-removal test as the example.**

`ChatPage` owns UI interaction mechanics (opening a workspace, sending a
message, checking whether specific text is present/absent in the
rendered page). It does NOT own the actual document-removal operation
itself, which goes through `AnythingLLMApiClient.removeDocuments()` --
a deliberate API-layer action, not a UI click sequence, since the test's
real assertion (vector-search returns zero results after removal) is a
backend-correctness question the UI can't directly answer. The page
object's role in that test is narrower: confirm the removed document's
name is no longer referenced anywhere visible, a UI-level sanity check
layered on top of the real API-level assertion.

**Q7. Why does `LoginPage.login()` call `dismissRecoveryCodesModalIfPresent()` unconditionally on every login, rather than only for test flows that know they're creating a brand-new user?**

Centralizing the check in the shared `login()` method means every
caller -- whether logging in as the pre-existing admin account or a
freshly-created test user -- gets correct behavior automatically,
without each test file needing to remember whether ITS specific account
happens to be brand-new. The method's own short timeout-and-return-if-
absent design makes the unconditional check cheap for the common case
(an existing account, where the modal never appears) while still
handling the one-time case correctly when it does.

**Q8. What's the actual difference in test-design responsibility between `Workflow1`'s API-driven user/workspace setup and its UI-driven login/signout assertions?**

Setup (creating the user, creating the workspace, assigning membership)
goes through the API client specifically because it's faster and more
reliable than driving an admin-panel UI flow to accomplish the same
state change -- the TEST isn't about whether an admin CAN create a user
through the UI (a separate, not-yet-built scenario), it's about whether
a CORRECTLY-PROVISIONED user can log in and use their own account
correctly. Keeping setup on the API layer and the actual assertion on the
UI layer is a deliberate separation of "getting into the right state" from
"testing the thing this workflow is actually about."

**Q9. Why does `ChatPage.signOut()` match the account-avatar button structurally (`button text matches ^[a-zA-Z]{2}$`) rather than by a fixed selector?**

The avatar button's visible text is the logged-in user's own two-letter
initials, which differ per account (confirmed live: "AD" for admin,
different initials for a test account like "qa_user..."). A structural
match on the TEXT PATTERN (exactly two letters) rather than a specific
hardcoded string means the same method correctly signs out whichever
account is currently logged in, without needing a parameter telling it
what to expect.

**Q10. Describe the actual boundary this project's page objects maintain around NOT performing cleanup/teardown logic themselves -- using `Workflow2`'s temp-file deletion as the counter-example that proves the rule.**

Page objects generally own only UI interaction, not test-level resource
lifecycle (creating/deleting workspaces, users, or temp files) --
`AnythingLLMApiClient` and the test files themselves own that. The ONE
apparent exception, `Workflow2`'s own try/finally around a temp file
(not inside `ChatPage` at all), actually reinforces the boundary: the
cleanup logic lives in the TEST file specifically because it's about
managing a test-local resource (an OS temp file the test itself created),
not something `ChatPage` has any business knowing about or owning.
