# AI in Test Automation

Grounded in `ai-agentic-testing/` -- a standalone, Playwright-JSON-report
failure-triage tool, carried over from the sibling OTT project and
adapted here, plus the broader question of where AI genuinely helps
versus where it was deliberately kept out of this project -- a question
with an extra layer of nuance here, since the APPLICATION under test is
itself AI-powered.

---

**Q1. What does this project's AI tool actually do, in one sentence, and what does it explicitly NOT do?**

It reads a Playwright JSON test report and writes a markdown root-cause
analysis (category, plain-language explanation, suggested fix) for
every failed or flaky-but-passed test. It does NOT modify any test file,
does NOT retry or re-run anything itself, and does NOT make a pass/fail
decision -- it produces a report a human reviewer still has to act on.

**Q2. This project tests an AI-powered application. Does the triage tool itself understand anything about RAG, citations, or LLM behavior specifically?**

No, and deliberately not. The tool classifies failures purely from
generic Playwright error-text patterns (timeout language, assertion
mismatches, connection errors) -- it has no special-cased knowledge of
RAG, embeddings, or LLM latency. A test failure caused by the model's
own slow generation surfaces through the SAME generic "Locator / timing"
or "Test timeout" category the tool already has, which is itself a
useful confirmation that the tool's domain-agnostic design generalizes
correctly to a domain (AI applications) it wasn't specifically built
for.

**Q3. Why does the tool work both with AND without `ANTHROPIC_API_KEY` set, and why does that matter specifically for a QA framework testing an AI product?**

Without the key, a rule-based heuristic classifies failures from the
error text alone -- no network call, no secret required. This matters
here in a specific, slightly ironic way: a project whose CI already pays
real time cost running ANOTHER AI model (the embedded Lemonade LLM, for
the actual RAG tests) should not ALSO require a paid external API key
just to get a usable CI failure report -- the offline fallback means a
CI run or a reviewer without `ANTHROPIC_API_KEY` configured still gets a
working triage report, independent of whichever AI system is actually
under test.

**Q4. This project was adapted nearly verbatim from the OTT project. What EXACTLY changed, and what does that near-zero-change confirm about the tool's design?**

Only the LLM prompt's framing string changed, from "OTT streaming-
platform QA framework" to "RAG automation QA framework" -- the
classification heuristic, the report format, the CI wiring pattern, and
the fallback logic are all identical. This confirms the tool's design is
genuinely domain-agnostic: it operates purely on the STRUCTURE of a
Playwright JSON report (identical regardless of what application the
suite tests), not on anything specific to streaming media or document
RAG.

**Q5. Describe the actual heuristic classification logic -- what specific error-text patterns map to which category, and why those categories specifically for THIS project's own failure history?**

Four categories, each matched by a distinct regex against the
error/stack text: "Locator / timing," "Assertion / data mismatch,"
"Environment / connectivity," and a "Flaky (passed on retry)" category
checked first. These map directly to this project's own real failure
history -- including, concretely, the Recovery-Codes-modal XPath bug
(which surfaced as a timeout/element-not-found failure, correctly
bucketed as "Locator / timing") and the `Workflow3` timeout-under-load
investigation (also correctly bucketed there, since the raw error text
genuinely was a timeout, even though the real cause was a latency-budget
problem specific to this project's LLM, not a locator issue).

**Q6. When the LLM path IS used (API key present), what specific instruction does the prompt give Claude, and why constrain the response format so tightly?**

The prompt asks for exactly three labeled sections -- `CATEGORY:`,
`EXPLANATION:`, `SUGGESTED_FIX:` -- each on its own line, no markdown
headers. Constraining the format this tightly means the tool can
reliably parse the response with a simple regex regardless of how
verbose or creatively-formatted the model's natural response style might
otherwise be, keeping the markdown report's structure consistent whether
a given failure was analyzed by the heuristic or the LLM.

**Q7. What happens if the LLM call itself fails (network error, rate limit, malformed response) when `ANTHROPIC_API_KEY` IS set?**

It catches the failure and falls back to the offline heuristic for that
specific failure, logging the error to stderr rather than crashing the
whole analysis run or silently producing an empty/broken report entry.
This means a transient API issue degrades the QUALITY of one failure's
explanation, not the tool's ability to produce a complete report across
all failures in that run.

**Q8. This project deliberately did NOT build a "self-healing" test runner, and separately, did NOT try to make the APPLICATION's own agentic chat behavior deterministic by disabling its tool-calling ability entirely. What's the common thread in both decisions?**

Both decisions reflect the same underlying principle: don't paper over
genuine non-determinism or genuine failures with automation that hides
the real signal. A self-healing test runner risks silently masking a
real regression as often as it correctly adapts to one; forcibly
disabling the application's own tool-calling ability everywhere would
mean the test suite no longer exercises the REAL product behavior a user
would actually experience. In both cases, the chosen path was instead to
route the thing that NEEDS to be deterministic (correctness assertions)
through a path confirmed to BE deterministic (the non-agentic API
endpoint), while leaving the real, sometimes-non-deterministic behavior
observable and testable on its own terms elsewhere.

**Q9. Where else in this project's actual development process (not the shipped tool) was an AI agent used, and what's the key distinction between that use and what the shipped `ai-agentic-testing` tool does?**

Extensive live investigation was used DURING development to understand
AnythingLLM's real behavior before writing assertions against it --
calling the live API directly, reading its Prisma schema and server
source on GitHub, capturing real WebSocket frames to diagnose the
agentic tool-calling non-determinism, querying the live SQLite database
to confirm the `workspace_chats.response` JSON shape. That's a
development-time research activity, fundamentally different from the
SHIPPED `ai-agentic-testing` module, which is a standalone,
deterministic-input (a JSON report), narrowly-scoped (failure triage
only) tool meant to run unattended in CI.

**Q10. If a hiring manager asked "why should I trust that this AI-assisted project's test results about an AI PRODUCT aren't themselves fabricated or hallucinated," what's the concrete, verifiable answer this project's own history provides?**

Every specific claim in this project's code comments and documentation
("confirmed live," "confirmed via container logs," "confirmed via a real
WebSocket capture") corresponds to an actual verification step taken
during development -- a real HTTP call, a real SQLite query, a real
captured network frame -- not an assumption dressed up as a fact. This
project's own debugging history (doc 10) includes a specific instance
where a plausible non-determinism FIX (disabling two agent skills) was
confirmed to have been ATTEMPTED but NOT confirmed to actually be
effective (the setting read back empty after being set) -- and that
honest, unresolved gap is documented directly rather than glossed over,
a concrete demonstration of the project reporting what it actually
verified, not what would be convenient to claim.
