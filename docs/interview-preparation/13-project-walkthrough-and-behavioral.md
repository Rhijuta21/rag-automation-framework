# Project Walkthrough & Behavioral Questions

How to talk about this project in an interview -- a project summary,
then STAR-structured answers to common behavioral prompts, each grounded
in something that actually happened while building it.

---

## 30-second project summary

"I built a dual-stack (Selenium Java + Playwright TypeScript) automation
framework against AnythingLLM, a real, self-hosted open-source RAG
(Retrieval-Augmented Generation) application -- not a toy mock, and
running a genuinely local, CPU-only LLM with no paid API dependency
anywhere in the pipeline. It covers six workflows end-to-end: user
onboarding and authentication, document upload and embedding, chat Q&A
with citation verification, workspace permissions and sharing, admin
content and system management, and a pure-API programmatic workflow.
Beyond the UI layer, there's a dedicated REST API test suite, a shared
SQLite database-validation layer, a fully automated and idempotent
provisioning pipeline (enabling multi-user mode, configuring and
downloading the embedded LLM, embedding fixture documents -- all over
pure REST calls), a CI/CD pipeline, and a small AI-assisted failure-
triage tool. Most of what made it interesting wasn't writing the happy-
path tests -- it was the real, confirmed bugs along the way: a two-step
upload/embed pipeline that silently fails retrieval if you only call the
first step, a container-boot race in the embedded LLM engine, and a
genuinely non-deterministic agentic chat path where the model itself
sometimes chooses to invoke a tool instead of answering from the context
it already correctly retrieved."

---

**Q1. "Tell me about a time you found a bug that wasn't where you expected it."**

**Situation:** A chat question with document context that vector-search
confirmed was correctly retrieved still sometimes returned a wrong or
"not available in context" answer, specifically through the web UI.
**Task:** Determine why correct retrieval wasn't producing a correct
answer, without assuming the retrieval layer itself was somehow broken.
**Action:** Rather than keep tweaking retrieval settings, I captured the
actual network traffic (including the WebSocket stream the UI chat uses)
during a live reproduction, which revealed the model itself was choosing
to invoke a "web-browsing" tool instead of using the context it had --
a genuinely different failure layer than retrieval.
**Result:** Redesigned the test suite's correctness assertions to route
through AnythingLLM's plain, non-agentic chat API endpoint (confirmed
live to never invoke tools), while keeping the UI test for what it's
actually good at: proving the real interaction works, not asserting on
an output path confirmed to be non-deterministic.

**Q2. "Describe a situation where you had to decide between a quick fix and a more thorough one."**

**Situation:** A test that made two sequential slow LLM calls started
timing out under the project's existing global timeout.
**Task:** Decide whether to raise the GLOBAL timeout (quick, but slows
failure detection for every other test) or investigate further.
**Action:** I first confirmed the failure was genuinely reproducible in
isolation (ruling out transient load), then measured the model's actual
confirmed latency range (as fast as 30 seconds, as slow as ~150 seconds
per call) before deciding on a fix -- a test-SPECIFIC timeout override
for the one test that genuinely needs more budget, not a global change
that would mask slow-failing tests elsewhere.
**Result:** The fix matched the actual problem's scope precisely,
without degrading the fast feedback loop every other test in the suite
still benefits from.

**Q3. "Tell me about a time you had to learn a new system quickly to get your work done."**

**Situation:** AnythingLLM's own documentation doesn't clearly specify
several behaviors this project needed to depend on -- the exact JSON
shape persisted for a chat exchange, the precise two-step upload/embed
requirement, or the exact onboarding-vs-multi-user-mode distinction.
**Task:** Build correct, meaningful tests and a reliable provisioning
script against rules with no clear written specification.
**Action:** Treated the live, running application (and its own public
GitHub source, including its Prisma schema and server endpoint
implementations) as the actual specification -- reading the real route
handlers directly, querying the real database after real operations,
and capturing real network traffic rather than guessing from
documentation or plausible assumptions.
**Result:** A provisioning script and test suite built entirely on
confirmed, reproducible behavior, with every non-obvious claim traceable
back to a specific verification step.

**Q4. "Describe a time you improved a process or tool beyond what was strictly asked."**

**Situation:** The project's own research proposal called for
AnythingLLM configured with "a genuinely free/local LLM backend (e.g.,
Ollama)" -- the natural, most commonly documented choice.
**Task:** Get a reliable, CI-reproducible LLM backend working.
**Action:** Rather than default straight to standing up a separate
Ollama container (the more heavily-documented path), I investigated
AnythingLLM's own built-in Lemonade engine option first, confirmed it
satisfied the exact same requirement (free, local, no paid key) with a
simpler single-container architecture, and proposed the switch as a
refinement rather than silently deviating from what had been approved.
**Result:** A simpler provisioning pipeline (one container instead of
two, no cross-container networking to configure) that still fully
satisfies the original requirement's actual intent.

**Q5. "Tell me about a time you had to balance thoroughness against time constraints."**

**Situation:** A provisioning-script mitigation for the agentic tool-
calling non-determinism (disabling two default agent skills) appeared to
succeed (the API call returned success) but its actual effect couldn't
be confirmed -- a follow-up read of the same setting came back empty.
**Task:** Decide how much further to investigate a secondary mitigation
whose core problem was already structurally worked around elsewhere.
**Action:** Rather than keep digging into a secondary nicety (especially
given the PRIMARY fix -- routing correctness assertions through the
non-agentic API -- was already confirmed solid), I documented the
observed discrepancy honestly in the code and moved forward, rather
than either silently dropping the mitigation attempt or over-
investigating a question whose answer didn't change the suite's actual
reliability.
**Result:** An honest, documented account of what was attempted and what
was and wasn't confirmed, without spending disproportionate time
verifying a mitigation that wasn't load-bearing for the suite's actual
correctness guarantees.

**Q6. "Describe a disagreement you had with a requirement or a design decision, and how you handled it."**

**Situation:** The project's own planning phase proposed a specific list
of six candidate RAG applications to research, implicitly suggesting any
of several (including some with heavier infrastructure requirements)
could be reasonable choices.
**Task:** Select the SINGLE best target, not just a plausible one, for a
project meant to demonstrate a complete, CI-reproducible QA framework.
**Action:** Rather than pick the first reasonable-looking candidate, I
researched each alternative's REAL, confirmed constraints -- license
terms (not just "open source" as a label), actual Docker Compose
service counts, actual database backend types -- and ranked them against
the project's specific needs (a genuine relational DB-validation layer,
CI-reproducibility without a paid API, a single-container footprint)
rather than against generic RAG-feature completeness alone.
**Result:** A target choice (AnythingLLM) whose tradeoffs were explicit
and justified in writing before any code was built around it, rather
than discovered as a problem partway through implementation.

**Q7. "Tell me about a time you had to be confident a test failure was NOT a bug in the application."**

**Situation:** A test asserting on exact chat-answer correctness
intermittently failed with a plausible-sounding but technically wrong
answer, despite the underlying document retrieval being independently
confirmed correct via direct vector-search calls.
**Task:** Determine with confidence whether this was a real application
bug (retrieval/generation pipeline broken) or something else entirely.
**Action:** I captured the actual request/response traffic for the
specific failing interaction, which revealed the model had chosen an
agentic tool-call path instead of a direct context-grounded answer --
confirmed via the literal tool-invocation message in the captured
stream, not inferred from the wrong answer alone.
**Result:** Confidently ruled out a retrieval/application bug with
direct evidence, then redesigned the test's assertion layer around the
confirmed-deterministic API path instead of trying to force the UI's
agentic path to behave deterministically (which isn't fully within this
project's control to guarantee).

**Q8. "What would you do differently if you were starting this project over?"**

Confirm the exact non-agentic chat endpoint's behavior (and the thread-
based UI chat's agentic framework involvement) BEFORE writing any
UI-driven citation-correctness assertions, rather than discovering the
non-determinism only after a test started intermittently failing. The
individual fix was correct and well-understood once found, but
investigating the UI chat architecture's actual request path up front --
the same kind of live network-capture investigation that eventually
found the issue -- would have avoided designing a test around an
assumption (the UI chat path is deterministic) that didn't hold, rather
than needing to redesign that test's assertion layer after the fact.
