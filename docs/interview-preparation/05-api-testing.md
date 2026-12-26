# API Testing

Grounded in `api-tests/` -- 15 tests against AnythingLLM's real public
REST surface, no browser involved -- and `AnythingLLMApiClient`, the
shared authenticated-session client both the API suite and both UI
stacks build on.

---

**Q1. Describe the two genuinely different authentication schemes this project confirmed AnythingLLM uses, and why a single client needs both.**

A static admin API key (`Bearer <key>`) authenticates `/api/v1/*`
routes; a session JWT (returned by `POST /api/request-token`)
authenticates the plain `/api/*` routes, including workspace-membership
and deletion endpoints that explicitly reject the API key. Confirmed
live: calling `/api/admin/workspaces/:id/update-users` with the API key
returns a 403, the same as an entirely invalid credential would -- the
two auth schemes aren't interchangeable even for an admin-level
operation.

**Q2. What two specific status codes does this project confirm for an unauthenticated/misauthenticated v1 API call, and why does asserting the EXACT code matter rather than "any 4xx"?**

A missing Authorization header returns 403; an invalid (but present) API
key ALSO returns 403, with a real error body (`{"error":"No valid api
key found."}`) -- confirmed by two separate direct calls before writing
either assertion. Both happen to be the same code here (unlike the
login-token flow, which distinguishes differently), but the test still
asserts the SPECIFIC code and the specific error message, because a
regression where this server started returning a vague 401 or a generic
500 for one case but not the other would represent a real behavior
change worth catching.

**Q3. Describe the confirmed difference between a wrong-password login attempt and a missing-Authorization-header v1 API call, in terms of status code AND response body shape.**

A wrong password against `/api/request-token` returns 401 with a JSON
body (`{"user":null,"valid":false,"token":null,"message":"[001] Invalid
login credentials."}`); a missing-auth v1 API call returns 403, often
with no comparable structured body for that specific case. These are
genuinely different endpoints with genuinely different authentication
models (session login vs. API key), confirmed as two separate test
cases rather than assumed to behave identically just because both are
"an auth failure."

**Q4. What does the test "uploading to a non-existent workspace slug does not silently succeed" actually confirm, and what was the SURPRISING part of the real behavior?**

The surprising, confirmed-live part: the upload call itself still
returns `success: true` with real document metadata, EVEN THOUGH the
target workspace slug doesn't exist -- the document gets staged into the
global document library regardless of workspace validity, it's simply
never attached to anything. The test's actual assertion isn't "this
fails" (it doesn't) but "this doesn't silently claim to have attached a
document to a workspace that was never touched" -- a more precise and
more honest claim about what was actually confirmed, rather than
asserting a failure that doesn't occur.

**Q5. Describe the real behavior difference confirmed between a workspace that has zero documents versus a workspace slug that doesn't exist at all, when fetched via `GET /api/v1/workspace/:slug`.**

Confirmed live via two separate direct calls: a genuinely non-existent
slug returns 404 with `{"error":"Workspace does not exist."}`; this is a
DIFFERENT response shape than what would be returned for an existing-
but-empty workspace (a 200 with an empty `documents` array). The initial
test draft assumed the former behaved like the latter (200 with an empty
array) -- confirming the real response directly caught and corrected
that assumption before it became a wrong, silently-passing assertion.

**Q6. What does the empty-message chat test confirm, and what's the actual response shape AnythingLLM returns for that specific failure?**

`POST /v1/workspace/:slug/chat` with an empty `message` string returns
400, with a body of `{"type":"abort","textResponse":null,"sources":[],
"close":true,"error":"Message is empty"}` -- confirmed live before
writing the assertion. This matters as a real validation boundary: the
server rejects the malformed request outright rather than sending an
empty prompt to the (slow, resource-consuming) LLM and getting back
whatever a model does with no actual question.

**Q7. Why does `rest-chat.spec.ts` use the pre-provisioned FIXTURE workspace rather than creating a fresh workspace and uploading a document per test, unlike most of the other REST test files?**

This file's tests are specifically about the REST CONTRACT's shape
(status codes, response field names, citation format) -- not about
proving the upload-then-embed pipeline itself, which `rest-documents.
spec.ts` and the workflow specs already cover independently. Reusing the
already-embedded fixture content (confirmed stable and present via the
idempotent provisioning script) avoids paying the cost of a fresh
upload+embed cycle for every test whose actual point is unrelated to
that pipeline.

**Q8. Describe why `api-tests` creates its own user/workspace per test rather than sharing fixtures across the `fullyParallel: true` suite.**

With true parallel execution, multiple tests can run concurrently
against the same server -- a shared mutable resource (a shared test
account, a shared workspace) would let one test's state changes bleed
into another concurrently-running test's assertions, producing flaky,
order-dependent failures. A fresh, randomly-named account/workspace per
test, created and torn down independently, means each test's assertions
are only ever about state IT created, regardless of what else is running
concurrently -- the standard isolation requirement for genuine
parallelism.

**Q9. What real finding from `rest-users.spec.ts`'s duplicate-username test required direct confirmation before being trusted, and what was initially assumed instead?**

The initial assumption was that creating a user with an already-taken
username would return a non-200 HTTP status. Confirmed live instead: the
endpoint returns 200, with `{"user":null,"error":"<message>"}` --
the FAILURE is communicated via the response BODY's own
success/error fields, not via the HTTP status code. The test asserts on
`body.user` being null and `body.error` being truthy, matching the real
confirmed contract, rather than a `res.status()` check that would have
passed trivially (200 is "ok") while missing the actual failure signal
entirely.

**Q10. If asked "how do you decide what belongs in the dedicated API suite versus what belongs in the UI workflow tests' API-driven setup code," what's this project's actual answer?**

The API suite asserts on the REST CONTRACT itself -- status codes, error
shapes, validation boundaries, auth behavior -- independent of any
specific user-facing scenario. The UI workflow tests use the SAME
underlying API calls, but only as SETUP/TEARDOWN scaffolding in service
of a UI-facing scenario (can a real user log in, can an admin manage a
workspace). The distinction is intent: a test in `api-tests/` fails
because the API itself misbehaved; a test in `playwright-typescript/`
using the same API call in its setup fails because of what that setup
was building toward, not because the setup call itself was wrong -- two
different failure modes the suite split deliberately keeps separable.
