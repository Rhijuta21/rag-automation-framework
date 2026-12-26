# Cross-Browser Testing

Grounded in `nightly-regression.yml`'s two cross-browser matrices
(Playwright chromium/firefox/webkit, Selenium chrome/firefox) and the
design decisions specific to testing a chat-UI-heavy application across
engines.

---

**Q1. Why does `e2e-tests.yml` run Playwright on Chromium only, while `nightly-regression.yml` runs a full matrix across chromium/firefox/webkit plus a separate Selenium matrix?**

Cost versus value at different cadences, compounded here by the real
cost of standing up AnythingLLM itself -- every matrix entry pays the
full provisioning cost (container boot, multi-user setup, ~1GB model
download) independently, since each matrix entry is a separate job/
runner. Chromium alone catches the overwhelming majority of real
regressions in this project's own experience (the Recovery-Codes-modal
XPath bug, the upload/embed two-step quirk, the agentic tool-calling
non-determinism -- none of these were browser-engine-specific). The full
matrix is reserved for the scheduled run specifically because of this
compounding cost.

**Q2. Why doesn't this project need the equivalent of the OTT project's `workers: 1` concurrency restriction at the Playwright-config level, given it also has a single shared, contention-sensitive backend resource (the LLM engine)?**

The constraint here is real but operates at a DIFFERENT layer: OTT's
Homestead plugin had genuine UI-session-level state corruption under
concurrent browser sessions (the "Who's Watching?" gate re-appearing).
This project's LLM-contention concern is about RAW GENERATION LATENCY,
not UI state corruption -- running tests concurrently wouldn't corrupt
anything, it would just make each individual chat() call slower due to
CPU contention, which is handled instead at the CI-workflow level
(sequential execution within `e2e-tests.yml`'s one job) rather than via
`workers: 1` in the Playwright config itself, since local development
runs typically don't hit the same contention a shared CI runner does.

**Q3. What's the actual confirmed cross-engine risk in this project's XPath-vs-accessible-name locator strategies, and was it ever actually observed to differ between browsers?**

The XPath `text()` vs `normalize-space(.)` bug (doc 1, Q1) was found in
the SELENIUM stack specifically, and Selenium's XPath evaluation engine
behaves consistently across the browsers it was tested against (Chrome,
Firefox) -- it wasn't a cross-browser-specific bug, it was a cross-TOOL
difference between Selenium's XPath engine and Playwright's accessible-
name-based locator engine. This project did not confirm a genuine
cross-BROWSER behavior difference for any of its locator strategies; the
more interesting, confirmed difference in this project was cross-TOOL,
not cross-engine.

**Q4. Why does this project's nightly Selenium matrix cover `chrome`/`firefox` but not `webkit`/Safari, unlike the Playwright matrix which does include webkit?**

Selenium's WebDriver support for Safari/WebKit requires `safaridriver`,
which is macOS-only and not available on the Ubuntu GitHub-hosted
runners this project's CI uses -- confirmed as a standard constraint
across this portfolio (the same reasoning applies to the sibling OTT and
Banking projects' Selenium matrices), not something unique to this
project's own application. Playwright's bundled WebKit build, by
contrast, runs on Linux directly, which is exactly why the Playwright
matrix CAN cover three engines while the Selenium matrix is limited to
two.

**Q5. Why does `WebDriverManager.chromedriver().setup()`/`.firefoxdriver().setup()` matter specifically for this project's CI, given GitHub-hosted runners' browser versions change over time?**

Keeping a `chromedriver`/`geckodriver` binary in sync with whatever
Chrome/Firefox version a given runner happens to ship is a manual,
constantly-breaking chore if pinned to a specific version in advance.
`WebDriverManager` resolves and caches the matching driver version at
runtime instead, which is exactly why `nightly-regression.yml`'s
`selenium-cross-browser` job can run correctly against whatever browser
version the runner ships without this project's own configuration
needing to track driver versions.

**Q6. Describe a design choice in `ChatPage`/`LoginPage` that's genuinely browser-engine-agnostic by construction, versus one that could have silently broken on a different engine.**

The combined-label locator for the Recovery-Codes-modal button
(`getByRole('button', { name: /^(Download|Close)$/ })` in Playwright;
the `normalize-space(.)`-based XPath in Selenium) relies only on
standard accessible-role/accessible-name computation or standard XPath
string-value semantics -- both are part of their respective
specifications, not engine-specific behavior. A design that WOULD have
silently broken on a different engine: the original Selenium XPath using
`text()` instead of `normalize-space(.)` wasn't actually a cross-browser-
engine risk (it failed identically regardless of which browser Selenium
was driving, since the bug was in XPath semantics, not rendering) -- a
useful distinction between "cross-tool" bugs and genuine "cross-browser-
engine" bugs this project learned to tell apart.

**Q7. Why does this project's cross-browser strategy deliberately NOT attempt to run the DB-validation suite across multiple browsers at all?**

`db-validation.spec.ts` drives a few real API/UI actions (to produce real
state) and then queries the SQLite snapshot directly; its actual
assertions are entirely database-layer, with no dependency on how any
browser engine renders anything. Running it under three separate browser
engines in the nightly matrix would triple its runtime (and, in this
project's case, triple the already-nontrivial provisioning + model-
download cost per matrix entry) for zero additional coverage, since the
thing varying across browsers (rendering, DOM timing) is specifically
the part this suite doesn't touch.

**Q8. If a nightly cross-browser run showed Firefox and WebKit passing but Chromium failing on a chat-correctness-dependent test that passes reliably in `e2e-tests.yml`'s Chromium-only PR gate, what would that specific pattern suggest?**

Given this project's own confirmed finding that chat-answer correctness
depends on the MODEL's own non-deterministic tool-choice behavior (not
browser rendering), that pattern would suggest the failure is more
likely LLM-generation variance (different matrix entries' Lemonade
engines could plausibly produce different sampling outcomes for the same
question) than a genuine Chromium-specific UI bug -- a materially
different first hypothesis than it would be for a project (like OTT)
where chat/citation correctness isn't itself subject to model-level
non-determinism.

**Q9. Why does this project's Selenium cross-browser job need NO equivalent of OTT's GStreamer-codec-plugin fix for Firefox?**

OTT's fix was specifically for VIDEO PLAYBACK codec support, a concern
entirely absent from this project -- there's no media playback anywhere
in its six workflows. This is a direct, confirmed example of how a
cross-browser CI fix genuinely specific to one application's domain
(media streaming) doesn't generalize to a different application
(document RAG), even when both projects share the same underlying CI
infrastructure pattern.

**Q10. What would this project's own nightly cross-browser run actually cost, in rough terms, and why does that number matter for deciding how OFTEN to run it?**

Five total matrix entries (3 Playwright + 2 Selenium), each independently
provisioning a fresh AnythingLLM container and downloading a full copy of
the ~1GB LLM model, each running a suite with multiple 30-150-second
chat() calls -- a meaningfully larger total cost than either OTT's or
Banking's nightly runs, which don't carry an equivalent per-matrix-entry
download cost. This cost is a direct, confirmed reason the schedule stays
at once-daily rather than, say, on every merge to main -- the tradeoff
of cross-browser confidence versus total compute cost tips further
toward "less frequent" specifically because of this project's own LLM-
hosting choice.
