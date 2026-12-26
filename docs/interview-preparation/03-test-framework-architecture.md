# Test Framework Architecture

Grounded in the repo's overall shape -- two independent UI stacks, a
shared database-validation layer, a dedicated API suite, and a fully
automated, idempotent Docker provisioning pipeline tying them together.

---

**Q1. Why does this project implement every one of the six workflows TWICE, independently, in Selenium Java and Playwright TypeScript, rather than once?**

Building the same assertion in two different tools against the same live
AnythingLLM instance surfaced a real bug in ONE stack's locator strategy
that the other stack's different approach didn't share: the Recovery-
Codes-modal dismissal button's label-in-a-nested-element problem broke
Selenium's naive `text()`-based XPath while Playwright's accessible-name-
based `getByRole` locator worked on the identical markup from the start
-- a concrete demonstration of how two different tools' different
underlying matching strategies can catch (or miss) the same class of
real-world DOM structure.

**Q2. Describe the full, real chain of what happens when a CI job (or a developer locally) runs `docker compose up -d --wait`, through to a test actually being able to chat with a document -- not just "AnythingLLM starts."**

`docker compose up -d --wait --wait-timeout 120` only waits for the
container's own `HEALTHCHECK` (`/api/ping`) to report healthy -- it does
NOT enable multi-user mode, mark onboarding complete, configure or
download the LLM engine, or create the fixture workspace.
`docker/provision-anythingllm.mjs` does all of that afterward, purely
over AnythingLLM's own REST API: creating the admin account, marking
onboarding complete (a genuinely SEPARATE flag from multi-user mode,
confirmed live), waiting for the embedded Lemonade engine to finish
installing itself, downloading a real ~1GB model, configuring it as the
system LLM provider, and creating a fixture workspace with two
pre-embedded documents. Only once that script completes does a test
actually have a working admin account, a configured LLM, and queryable
fixture content to run against.

**Q3. Why is `provision-anythingllm.mjs` written to be IDEMPOTENT (safe to run against an already-provisioned instance) rather than assuming it only ever runs once against a fresh container?**

The same script needs to work correctly for CI (always a genuinely fresh
container) AND for local development (often a container a developer
re-used from a previous session) without maintaining two divergent
variants. Every step checks real server-reported state first --
`MultiUserMode`, `onboardingComplete`, the Lemonade engine's own
downloaded-models list, the configured `LLMProvider`, existing
workspaces/documents -- before acting, confirmed by re-running the
full script against an already-provisioned instance and observing every
step correctly report "already done -- skipping" rather than erroring or
duplicating state.

**Q4. Describe a concrete two-stage bug this project's own provisioning script hit, and the actual diagnostic process that found the real cause.**

The embedded Lemonade LLM server starts automatically on container boot
(confirmed via container logs: "lemond started on port 13355"
immediately), but needs time to download and install its own `lemond`
binary first -- a genuinely fresh container's very first
`docker exec curl` against it failed outright with a connection-refused
error (curl exit 7). The fix added a `waitForLemonadeReady()` polling
loop. That alone wasn't sufficient: even after the engine itself was
reachable, the FIRST real `/Startup`-equivalent call downstream (model
download) could still fail transiently -- the actual, confirmed root
cause required reproducing the exact failure multiple times from a
genuinely fresh container (not assuming one fix based on one reproduction
was complete) before trusting the provisioning script end-to-end.

**Q5. Why does `database-validation/` exist as its own standalone directory imported by BOTH `playwright-typescript` and `api-tests`, rather than each project having its own copy of the DB-query logic?**

A single `db.ts` (plus the Java mirror, `DbHelper.java`, used
independently by the Selenium stack since Java modules don't share code
with TypeScript the way two TS workspaces can) means a schema fact
learned once -- e.g. that `workspace_chats.response` is a JSON STRING
containing `{text, sources, attachments, type, metrics}`, confirmed by a
live query rather than inferred from the Prisma schema alone -- is
encoded in exactly one place per language, not duplicated (and
potentially drifting) across every project that needs ground-truth DB
assertions.

**Q6. What's the actual difference in SCOPE between what `api-tests/` asserts versus what the UI-stack workflow tests assert, given both ultimately call the same AnythingLLM server?**

`api-tests/` asserts directly against AnythingLLM's REST surface with no
browser involved at all -- status codes, response bodies, and specific
error shapes (e.g. that a missing Authorization header and an invalid
API key BOTH return 403, but with genuinely different behavior depending
on whether a body is even checked; that a non-existent workspace slug
returns a real 404 with `{"error":"Workspace does not exist."}`, not a
200 with an empty result, confirmed by direct testing before writing
either assertion). The UI-stack workflow tests assert on what a real
USER experiences through the rendered web client. Both layers can be
correct independently.

**Q7. Why does this project's Docker setup need no custom multi-stage build (unlike the sibling banking-automation project targeting ParaBank), and what did that difference actually simplify?**

AnythingLLM publishes an official, actively-maintained Docker image
directly (`mintplexlabs/anythingllm`) -- there's no equivalent to
ParaBank's incomplete, deploy-only Dockerfile needing a wrapped build
stage. `docker/docker-compose.yml` references the upstream image
directly with `ENABLE_BUILT_IN_LLM=true`; all of this project's own
value-add work happens at the provisioning-script layer
(`provision-anythingllm.mjs`) instead of at the image-build layer.

**Q8. Describe the actual research process and reasoning that led to choosing AnythingLLM over the other real candidates considered (Open WebUI, Onyx, RAGFlow, Verba, LibreChat, Quivr, Khoj).**

Each alternative was ruled out for a specific, confirmed reason, not a
vague preference: Open WebUI's post-v0.6.6 license adds a mandatory
branding clause and isn't cleanly OSI-approved; Onyx is an
enterprise-connector-search tool (Slack/Confluence/Drive) with a 7+
container, 16-32GB-RAM-recommended footprint, a poor match for
"upload-a-document-and-ask" as the core scenario; RAGFlow's official
compose pulls in Elasticsearch, MySQL, and MinIO, the heaviest infra
footprint of the realistic candidates; Verba was archived by Weaviate
and has no relational database at all; LibreChat's primary datastore is
MongoDB (not relational), a weaker fit for a DB-validation layer built
around relational joins; Quivr's current repo has pivoted its stated
purpose away from document-chat RAG entirely. AnythingLLM's MIT license,
single-container footprint, genuine 3-tier RBAC, and real relational
schema (confirmed via its own Prisma schema file) were the deciding
factors.

**Q9. What's the actual flow of data from a failing Playwright or Selenium test run to the markdown report `ai-agentic-testing` produces, architecturally?**

Both the Playwright suites' `--reporter=json` output and (for Selenium)
Surefire's own results feed into the SAME `failureAnalyzer.ts` entry
point, which classifies each failure (via an offline heuristic, or an
LLM call if `ANTHROPIC_API_KEY` is set) and writes a single markdown
report. The analyzer itself has zero dependency on which stack produced
the failure -- it was carried over nearly verbatim from the sibling OTT
project with only the prompt's framing string changed from "OTT
streaming-platform QA framework" to "RAG automation QA framework,"
confirming the tool's design is genuinely stack- and domain-agnostic.

**Q10. Why does `e2e-tests.yml` run the Playwright, API, and Selenium suites sequentially within ONE job rather than as three parallel jobs, given they don't obviously share browser state the way OTT's Homestead-concurrency issue required?**

The embedded Lemonade LLM engine is a single CPU-bound process already
confirmed to be slow and latency-variable (single calls up to ~150
seconds) -- running multiple suites' chat-dependent tests concurrently
against the SAME engine would add CPU contention on top of an already
slow model, likely making the latency variance worse rather than
speeding up the overall job through parallelism. The tradeoff (a longer
single job versus three shorter parallel ones, each individually flakier)
was decided in favor of sequential execution for the same underlying
reason OTT chose sequential, even though the specific constraint being
avoided is different.
