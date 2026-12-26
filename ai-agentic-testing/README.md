# AI Agentic Testing

A small, standalone failure-triage tool: it reads a Playwright JSON test
report and writes a markdown root-cause analysis for every failed (or
flaky-but-passed-on-retry) test -- a category, a plain-language
explanation of what likely happened, and a concrete suggested fix
direction, so a human reviewing a CI run doesn't have to re-read every
raw stack trace from scratch.

## Why this design

- **Works both ways.** With `ANTHROPIC_API_KEY` set, each failure is sent
  to Claude for the explanation. Without it, a rule-based heuristic
  classifies the failure from the error text alone -- no network call,
  no secret required. This matters for a QA framework specifically:
  a reviewer cloning this repo, or a CI job without the key configured,
  should still get a usable (if less detailed) report, not a hard
  dependency on a paid API.
- **Consumes the standard Playwright JSON reporter**, not a custom log
  format -- works against any suite in this repo (`playwright-typescript`,
  `api-tests`) with zero changes to those suites, and against any other
  Playwright project.
- **Flags flaky-but-passed tests, not just hard failures.** A test that
  failed once and passed on retry is still worth a human's attention --
  it's silently green in a normal CI summary, which is exactly how
  flakiness goes unnoticed until it compounds. This project hit genuinely
  variable chat-generation latency from its local LLM (one confirmed
  single call took 147s; the global test timeout had to be sized around
  that, see docs/) -- exactly the class of failure this tool is meant to
  surface rather than let a retry silently absorb.

## Usage

```bash
# From whichever suite you want to analyze:
cd playwright-typescript   # or api-tests
npx playwright test --reporter=json > report.json

cd ../ai-agentic-testing
node src/failureAnalyzer.ts ../playwright-typescript/report.json
# -> writes ../playwright-typescript/failure-analysis.md by default,
#    or pass a second argument for an explicit output path.

# With an LLM-written analysis instead of the offline heuristic:
ANTHROPIC_API_KEY=sk-ant-... node src/failureAnalyzer.ts ../playwright-typescript/report.json
```

No build step: Node's native TypeScript support (stable since Node 23)
runs `src/failureAnalyzer.ts` directly.

## Wiring into CI

Run it as a non-blocking step after the test job, regardless of whether
that job passed or failed (`if: always()` in GitHub Actions), then upload
`failure-analysis.md` as a build artifact or post it as a PR comment.
`ANTHROPIC_API_KEY` is optional -- omit it entirely in a public/fork CI
run and the heuristic fallback still produces a usable report.

## What this is not

This is not a self-healing test runner, and it does not modify any test
file automatically. It stops at producing a human-readable report --
whether to act on a suggested fix is always a reviewer's call, which
matters most for the "Assertion / data mismatch" category: sometimes the
test is wrong, sometimes the application regressed, and only a human (or
a much more invasive agent with write access to the app's source) can
tell which.
