# CI/CD for Test Automation

Grounded in `.github/workflows/` -- three workflows plus a shared
`setup-anythingllm` composite action wrapping the project's own
idempotent provisioning script, each validated with `actionlint` before
being trusted.

---

**Q1. Why does this project split CI into three separate workflows (`pr-checks.yml`, `e2e-tests.yml`, `nightly-regression.yml`) instead of one that does everything?**

Different feedback-speed requirements for different kinds of problems.
`pr-checks.yml` catches a TypeScript type error or a Java compile
failure in well under a minute with no Docker involved. `e2e-tests.yml`
is the real functional gate -- all six workflows in both stacks, the
API suite, and the DB-validation suite, Chromium-only, on every push/PR
-- slower (a full AnythingLLM container has to be provisioned AND a
~1GB model downloaded) but still a reasonable wait. `nightly-regression.
yml` pays the full cost of cross-browser coverage once a day, since
paying that cost (and the model-download cost again, per matrix entry)
on every single PR would be disproportionate for marginal extra
confidence.

**Q2. Describe exactly what the `setup-anythingllm` composite action does, and why it's a composite action rather than repeated steps in each workflow file.**

Two steps: `docker compose up -d --wait --wait-timeout 120` (waits for
the container's own healthcheck), then running
`docker/provision-anythingllm.mjs` and capturing the admin API key it
prints (`ANYTHINGLLM_ADMIN_API_KEY=...`) into `$GITHUB_ENV` so later
steps can read it. Three separate workflows all need a fully-provisioned
AnythingLLM instance (admin account, onboarding complete, LLM engine
configured, fixture workspace embedded) before their test steps can run
-- duplicating those two steps across three files is exactly what a
composite action exists to avoid.

**Q3. Why does `e2e-tests.yml` run the Playwright, API, and Selenium suites sequentially in ONE job rather than as separate parallel jobs?**

The embedded Lemonade LLM engine is a single CPU-bound process already
confirmed to be slow and latency-variable (single `chat()` calls up to
~150 seconds) -- running multiple suites' chat-dependent tests
concurrently against the SAME engine instance would add CPU contention
on top of an already slow model. Sequential execution within one job
avoids that, at the cost of a longer overall job runtime than three
parallel jobs would take individually.

**Q4. Describe what was ACTUALLY verified locally, command-by-command, before trusting `pr-checks.yml`, `e2e-tests.yml`, and `setup-anythingllm` in CI, rather than just writing the YAML and hoping.**

The literal `npx tsc --noEmit -p playwright-typescript/tsconfig.json` and
`-p api-tests/tsconfig.json` commands from the workflow file; the
literal `mvn test-compile` command for the Java side; and the real
`docker compose up -d --wait --wait-timeout 120` plus
`node docker/provision-anythingllm.mjs` sequence, run end-to-end against
a genuinely fresh container multiple times (including the Lemonade-
readiness race condition that was only found by reproducing a fresh-
container run several times, not by reasoning about the code once).
Every command that appears in a workflow file was run locally first,
exactly as written.

**Q5. Why is every workflow in this project validated with `actionlint` before being committed, rather than just letting GitHub's own UI catch problems after a push?**

`actionlint` catches entire classes of YAML/Actions-syntax mistakes
(disallowed contexts in `if:` conditionals, invalid `uses:` references,
malformed matrix definitions) locally, in seconds, before a push --
cheaper and faster than discovering the same mistake only after
triggering an actual CI run and waiting for it to fail. Running it
locally before every commit is standing practice across this entire
portfolio of projects, not something invented specifically for this one.

**Q6. Why does `nightly-regression.yml`'s Playwright job set `continue-on-error: true` on the test step itself, then explicitly fail the job afterward via a separate step checking `steps.tests.outcome`?**

Because the AI failure-analyzer step needs to run even when tests
failed -- that's the entire point of the tool (triage failures, not just
report a red X). If the test step were allowed to fail the job
immediately, the analyzer and artifact-upload steps would be skipped by
default. `continue-on-error: true` lets the job continue through
analysis and upload regardless of the test outcome; the final explicit
check against the recorded `outcome` restores the correct overall
pass/fail signal for the job as a whole, rather than letting the job
silently report green because the failing step was marked non-fatal.

**Q7. Why does `nightly-regression.yml`'s cross-browser matrix use `fail-fast: false`, and what would be lost if it didn't?**

`fail-fast: false` means one browser combination failing doesn't CANCEL
the other in-progress matrix jobs -- without it, a Chromium failure
early in the run would abort the still-running Firefox and WebKit jobs
before they finish, meaning a single nightly run could report "failed"
with NO visibility into whether the other two browsers were also broken
or genuinely fine. Given that EVERY matrix entry also independently pays
the cost of provisioning its own AnythingLLM container and downloading
its own copy of the model, losing partial results to a fail-fast
cancellation would waste that entire redundant cost for no information
gained.

**Q8. What artifacts does this project's CI upload, and why is upload gated on `if: always()` rather than only on success?**

Playwright HTML reports (TypeScript suites), the AI failure-analysis
markdown, Selenium screenshots, Surefire XML reports, and a full dump of
the AnythingLLM container's own logs -- all uploaded with `if: always()`
specifically so they exist even when the run FAILED, which is the
scenario they're most useful for. The container-log dump matters
particularly for this project: if the Lemonade engine's own installation
or model-download step failed in a way the test suite itself can't
diagnose, the container logs are often the only place that failure is
visible at all.

**Q9. How does `pr-checks.yml` type-check both `playwright-typescript` and `api-tests` -- which both import from the shared `database-validation` workspace -- with a single `npm ci`?**

The root `package.json`'s `workspaces` array covers all three
directories, so one `npm ci` at the repo root installs and links all
three, including `database-validation` as a workspace package the other
two can import by its declared name with no manual path setup. `npx tsc
--noEmit -p playwright-typescript/tsconfig.json` then type-checks that
workspace (and transitively, anything it imports, including
`database-validation/db.ts`) without a separate install step per
directory.

**Q10. What's the real, accepted cost tradeoff this project's CI pays for choosing a locally-run LLM over a paid external API, and how is that tradeoff documented rather than hidden?**

Every CI job that needs AnythingLLM has to download a real ~1GB model
file from scratch (no cross-run caching configured), on top of the
model's own slow, variable generation latency once running -- meaning
this project's CI jobs are genuinely SLOWER than they would be against a
paid, hosted LLM API. This tradeoff is accepted deliberately (no API key
required, zero per-run cost, fully reproducible without a secret) and
documented directly in this project's own CI comments and this
knowledge base, rather than left for a reader to discover by watching a
slower-than-expected job run.
