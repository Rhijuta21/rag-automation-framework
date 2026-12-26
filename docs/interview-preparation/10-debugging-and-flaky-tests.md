# Debugging & Flaky Test Troubleshooting

Grounded in the real, confirmed bugs this project found and fixed during
its own development -- in AnythingLLM itself, in its embedded LLM engine,
and in this project's own test code.

---

**Q1. Walk through the full diagnosis of why `isErrorShown()`/the equivalent Java check initially failed to detect a real, visibly-rendered login error.**

It first presented as a straightforward assertion failure: the real
"Error: [001] Invalid login credentials." text was visibly on the page
(confirmed via the captured page snapshot at failure time), yet the
check reported it as absent. The actual cause was a one-shot visibility
check with NO wait for the server round-trip -- the check ran
immediately after clicking Login, before the `/api/request-token` call
had resolved and the error paragraph had any chance to exist in the DOM
yet. The fix wraps the check in a proper wait/retry (`waitFor` in
Playwright, a polling `WebDriverWait` in Selenium) rather than a single
immediate check.

**Q2. Describe the FULL diagnosis of the Selenium-only Recovery-Codes-modal dismissal bug: what did it look like, what was tried first, and what was the actual root cause?**

It presented as the modal still showing "Download" (never progressing to
"Close") even after the dismissal method ran without throwing any
exception -- meaning the click wasn't failing loudly, it was silently
not affecting anything. A live debug script confirmed the SAME click,
performed manually outside the page-object method, DID correctly
transition the button's label -- ruling out "the click itself doesn't
work" and pointing at the LOCATOR itself. The actual root cause: the
XPath predicate `normalize-space(text())='Download'` only matches
direct text-node children, and the button's real label is wrapped in a
descendant element -- `text()` matched nothing, meaning
`driver.findElement(modalButtonBy)` was silently matching a DIFFERENT
element entirely (or failing an assumption elsewhere), not the real
button. The fix: `normalize-space(.)`, which considers the full
string-value including descendants.

**Q3. What general debugging lesson does Q2 demonstrate about trusting "no exception was thrown" as evidence that an action succeeded?**

A `findElement`/locator call that matches an UNINTENDED element (rather
than throwing `NoSuchElementException` because it matched nothing) can
silently click, read, or assert on the wrong thing entirely, with no
error signal at all -- the absence of an exception doesn't confirm the
action did what the code's AUTHOR intended, only that SOME matching
element was found and interacted with. Writing a quick, isolated debug
script that logs the ACTUAL element/text found at each step (not just
whether an exception was thrown) was what actually surfaced the real
mismatch here, rather than continuing to guess at fixes based on the
exception (or lack of one) alone.

**Q4. Describe the Lemonade engine readiness race this project found, and why a single "wait for /health" check wasn't sufficient.**

Confirmed via container logs: the embedded Lemonade LLM server starts
automatically on container boot ("lemond started on port 13355"), but
needs time to download and install its own binary first. A `docker exec
curl` against it immediately after the CONTAINER's own healthcheck
passed failed outright (connection refused, curl exit 7) on a genuinely
fresh container -- the container-level healthcheck and the Lemonade
engine's own readiness are two independent signals, and the former
passing doesn't imply the latter has. The fix added a dedicated
`waitForLemonadeReady()` polling loop checking the Lemonade engine's OWN
health endpoint directly, rather than assuming the container's
healthcheck covered every subsystem inside it.

**Q5. What's the actual, confirmed non-determinism this project found in AnythingLLM's agentic chat framework, and what was the full diagnostic path to finding it?**

A chat question with correctly-retrieved, relevant document context
sometimes produced a wrong or "not available" answer via the UI's
thread-based chat specifically -- while the SAME question via the plain
`/v1/workspace/:slug/chat` API endpoint reliably answered correctly.
Network-request capture during a live UI interaction revealed the real
mechanism: the UI routes through a `stream-chat`/agent-invocation
WebSocket flow, and the model (tool-calling-capable) sometimes chose to
invoke a "web-browsing" tool instead of just answering from the context
it already had. This was confirmed, not assumed, by capturing the actual
WebSocket frames and finding a literal "Assembling Tool Call: web-
browsing(...)" message in the stream.

**Q6. Having found the agentic non-determinism in Q5, what mitigation was attempted, and why does the project's documentation honestly report that the mitigation's effectiveness was NOT independently confirmed?**

`disabled_agent_skills: ['web-browsing', 'web-scraping']` was set via
`POST /api/admin/system-preferences` (confirmed: the call itself
returned `{"success":true}`). However, re-querying
`GET /api/admin/system-preferences-for?labels=disabled_agent_skills`
afterward showed the setting read back EMPTY, not the value just set --
a genuine, unresolved discrepancy between the write succeeding and the
read reflecting it. Rather than claim the mitigation definitely works
(when it's only confirmed to have been ATTEMPTED, not confirmed
EFFECTIVE), the project's own code comments document this honestly and
explain why it doesn't matter for test reliability regardless: every
deterministic correctness assertion goes through the non-agentic API
endpoint instead.

**Q7. Describe the actual test-timeout failure this project hit under full-suite-load conditions, and how it was distinguished from a real regression.**

`Workflow3`'s first test (two sequential `chat()` calls) timed out at
the then-global 240-second limit during a full-suite run. The standard
diagnostic -- re-running the SAME test in complete isolation -- was
applied, and it STILL failed, consistently, ruling out "just flaky under
load." The actual root cause: the model's own generation latency is
confirmed to vary up to roughly 150 seconds per call, and two slow calls
plus UI overhead can genuinely exceed 240 seconds even with nothing else
running concurrently. The fix was a test-specific, much longer timeout
override (`test.setTimeout(420_000)`), not a flakiness workaround,
because the failure was a real, reproducible budget problem, not
transient contention.

**Q8. What's the general principle this project applies for distinguishing "flaky under load" from "a real, consistently-reproducible bug," and why does it matter for deciding whether to keep debugging?**

The concrete test: run the SAME failing test completely in isolation,
with nothing else running concurrently or just before it. If it now
passes reliably, the failure was almost certainly an artifact of shared
load rather than a logic bug. If it STILL fails consistently alone (as
in Q7), that's the signal a real, specific cause exists and needs
addressing directly -- in that case, a genuine timeout-budget problem,
not something a retry would paper over.

**Q9. Describe the actual mistake and self-correction in this project's provisioning-script header comment, and why keeping documentation accurate after a root-cause is found matters.**

An earlier version of a comment described the first-login route's
behavior as "never root-caused, remains an open, unexplained finding" --
written at a point in a SIBLING project's history before the actual
cause (a container-boot timing race) had been found. Once the real
mechanism was confirmed (via reproducing the failure from a genuinely
fresh container multiple times), the comment was updated to describe the
actual confirmed cause rather than leaving a stale "this is a mystery"
note in the code -- a concrete example of documentation that would
otherwise actively mislead a future reader into re-investigating an
already-solved problem.

**Q10. What's this project's standing discipline for distinguishing "a real application bug" from "my test/assumption is wrong," and where did that discipline most directly prevent a wrong conclusion?**

Every non-obvious claim is verified via a DIRECT mechanism -- a real API
call, a real database query, a real container-log read, a real captured
network frame -- before being written into code comments or asserted on,
rather than assumed from documentation (sparse, for both AnythingLLM and
its Lemonade engine) or a plausible-sounding hypothesis. The clearest
instance is the non-existent-workspace-fetch investigation (doc 5, Q5):
the initial assumption (a 200 with an empty array, mirroring how an
empty-but-real workspace might respond) was directly disproven by a real
call, which returned a genuine 404 with a specific error message instead
-- confirmed before being written into a test assertion, not after a
test failure forced the correction.
