/**
 * AI Agentic Testing -- failure triage.
 *
 * Takes a Playwright JSON reporter file (`playwright test --reporter=json`)
 * and produces a markdown root-cause report for every failed test: a
 * category (locator/timing, assertion/data mismatch, environment, or
 * flaky-but-passed-on-retry), a plain-language explanation, and a
 * concrete suggested fix direction.
 *
 * Works two ways:
 *  - With ANTHROPIC_API_KEY set: each failure's error/stack is sent to
 *    Claude for the explanation and fix suggestion.
 *  - Without it: a rule-based heuristic classifies the failure from the
 *    error text alone (no network call, no secret required) -- slower to
 *    read, but the tool still runs standalone, which matters since this
 *    is meant to be runnable in CI or by a reviewer with no API key.
 *
 * Usage: node src/failureAnalyzer.ts <path-to-report.json> [output.md]
 */

interface FailureRecord {
  title: string;
  fullTitle: string;
  file: string;
  line: number | null;
  project: string;
  error: string;
  stack: string;
  retries: number;
  erroredThenPassed: boolean;
}

interface Analysis {
  category: string;
  explanation: string;
  suggestedFix: string;
}

// ---- Playwright JSON reporter parsing ----------------------------------

function collectFailures(report: any): FailureRecord[] {
  const failures: FailureRecord[] = [];

  function walkSuite(suite: any, filePath: string) {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        const results = test.results ?? [];
        const last = results[results.length - 1];
        const erroredThenPassed = results.length > 1 && last?.status === 'passed';

        if (last?.status === 'failed' || last?.status === 'timedOut') {
          const error = last.errors?.[0] ?? last.error ?? {};

          failures.push({
            title: spec.title,
            fullTitle: `${suite.title ? suite.title + ' > ' : ''}${spec.title}`,
            file: spec.file ?? filePath,
            line: spec.line ?? null,
            project: test.projectName ?? 'unknown',
            error: error.message ?? last.status,
            stack: error.stack ?? '',
            retries: results.length - 1,
            erroredThenPassed,
          });
        } else if (erroredThenPassed) {
          // Passed eventually, but only after at least one failure --
          // worth flagging as flaky even though the suite run is green.
          const firstFailure = results.find((r: any) => r.status === 'failed' || r.status === 'timedOut');
          const error = firstFailure?.errors?.[0] ?? firstFailure?.error ?? {};

          failures.push({
            title: spec.title,
            fullTitle: `${suite.title ? suite.title + ' > ' : ''}${spec.title}`,
            file: spec.file ?? filePath,
            line: spec.line ?? null,
            project: test.projectName ?? 'unknown',
            error: error.message ?? 'failed, then passed on retry',
            stack: error.stack ?? '',
            retries: results.length - 1,
            erroredThenPassed: true,
          });
        }
      }
    }

    for (const child of suite.suites ?? []) {
      walkSuite(child, filePath);
    }
  }

  for (const suite of report.suites ?? []) {
    walkSuite(suite, suite.file);
  }

  return failures;
}

// ---- Heuristic (offline) classification --------------------------------

function heuristicAnalysis(failure: FailureRecord): Analysis {
  const text = `${failure.error}\n${failure.stack}`;

  if (failure.erroredThenPassed) {
    return {
      category: 'Flaky (passed on retry)',
      explanation:
        'This test failed at least once but eventually passed within the configured retry budget. ' +
        'The error text below is from its first failing attempt, not its final (passing) one.',
      suggestedFix:
        'Treat as a real bug in the test, not the app, until proven otherwise: add an explicit wait ' +
        'for the specific signal the assertion depends on (a visible element, a network response, a ' +
        'DB-side state change) rather than relying on retry to paper over a race.',
    };
  }

  if (/Timeout.*exceeded|waiting for (locator|selector|element)/i.test(text)) {
    return {
      category: 'Locator / timing',
      explanation:
        'The test timed out waiting for an element or condition that never became true in time. This ' +
        'is either a locator that no longer matches anything in the current DOM (the UI changed, or the ' +
        'locator was always slightly wrong and got lucky before), or a genuine race -- the assertion ran ' +
        'before an async action (a toast, a redirect, a re-render) had finished.',
      suggestedFix:
        'Capture the failure screenshot/trace and check what was actually on screen at timeout. If the ' +
        'element exists under a different selector, fix the locator. If it never rendered yet, wait on a ' +
        'more specific, observable signal instead of a fixed timeout.',
    };
  }

  if (/expect\(.*\)\.(toBe|toEqual|toMatchObject|toContain)/i.test(text) || /Expected:.*\nReceived:/i.test(text)) {
    return {
      category: 'Assertion / data mismatch',
      explanation:
        'The test ran to completion but the actual value didn\'t match what was expected. This usually ' +
        'means either a genuine regression in app behavior, or the test\'s expected value is stale ' +
        '(hardcoded against data that since changed, or a calculation that doesn\'t account for a fee/' +
        'discount/rounding the app legitimately applies).',
      suggestedFix:
        'Compare the Expected/Received values in the error against the app\'s current real behavior ' +
        '(reproduce manually). If the app is right and the test is wrong, fix the expectation\'s source ' +
        'of truth rather than hardcoding the new number.',
    };
  }

  if (/ECONNREFUSED|net::ERR|socket hang up|ENOTFOUND|getaddrinfo/i.test(text)) {
    return {
      category: 'Environment / connectivity',
      explanation:
        'The test couldn\'t reach a dependency at all (the app server, the database, or an external ' +
        'service) -- this isn\'t a test logic problem, it\'s the environment not being in the state the ' +
        'test assumed.',
      suggestedFix:
        'Verify the target (Docker containers, dev server, DB) is actually up and reachable from where ' +
        'the test runs before re-investigating the test itself.',
    };
  }

  return {
    category: 'Uncategorized',
    explanation: 'This error didn\'t match any of the known patterns heuristically recognized here.',
    suggestedFix:
      'Read the full error/stack below directly, or re-run with ANTHROPIC_API_KEY set for an LLM-written analysis.',
  };
}

// ---- LLM-backed classification ------------------------------------------

async function llmAnalysis(failure: FailureRecord, apiKey: string): Promise<Analysis> {
  const prompt = `You are triaging a failed automated test for an RAG automation QA framework.

Test: ${failure.fullTitle}
File: ${failure.file}${failure.line ? ':' + failure.line : ''}
Project: ${failure.project}
Retries attempted: ${failure.retries}

Error:
${failure.error}

Stack:
${failure.stack.slice(0, 2000)}

Respond with exactly three sections, each on its own line, no markdown headers:
CATEGORY: <one short label, e.g. "Locator / timing", "Assertion / data mismatch", "Environment / connectivity", "Application bug">
EXPLANATION: <2-3 sentences, plain language, what most likely happened and why>
SUGGESTED_FIX: <1-2 sentences, a concrete, actionable next step>`;

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 400,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    throw new Error(`Anthropic API error ${response.status}: ${await response.text()}`);
  }

  const body = await response.json();
  const text: string = body.content?.[0]?.text ?? '';

  const category = /CATEGORY:\s*(.+)/i.exec(text)?.[1]?.trim() ?? 'Uncategorized';
  const explanation = /EXPLANATION:\s*(.+?)(?=\nSUGGESTED_FIX:|$)/is.exec(text)?.[1]?.trim() ?? text;
  const suggestedFix = /SUGGESTED_FIX:\s*(.+)/is.exec(text)?.[1]?.trim() ?? '';

  return { category, explanation, suggestedFix };
}

// ---- Report generation ----------------------------------------------------

function toMarkdown(failure: FailureRecord, analysis: Analysis, source: 'llm' | 'heuristic'): string {
  return `## ${failure.fullTitle}

- **File:** \`${failure.file}${failure.line ? ':' + failure.line : ''}\`
- **Project:** ${failure.project}
- **Retries attempted:** ${failure.retries}
- **Analysis source:** ${source === 'llm' ? 'Claude (ANTHROPIC_API_KEY)' : 'offline heuristic'}
- **Category:** ${analysis.category}

**What likely happened:** ${analysis.explanation}

**Suggested fix:** ${analysis.suggestedFix}

<details>
<summary>Raw error</summary>

\`\`\`
${failure.error}
\`\`\`

</details>

---
`;
}

async function main() {
  const [, , reportPath, outputPathArg] = process.argv;

  if (!reportPath) {
    console.error('Usage: node src/failureAnalyzer.ts <path-to-playwright-report.json> [output.md]');
    process.exit(1);
  }

  const fs = await import('node:fs/promises');
  const path = await import('node:path');

  // Strip a leading UTF-8 BOM -- Windows tools (PowerShell redirection
  // among them) routinely prepend one, and JSON.parse rejects it outright.
  let raw = await fs.readFile(reportPath, 'utf-8');
  if (raw.charCodeAt(0) === 0xfeff) {
    raw = raw.slice(1);
  }
  const report = JSON.parse(raw);
  const failures = collectFailures(report);

  if (failures.length === 0) {
    console.log('No failures (or flaky-but-passed tests) found in this report. Nothing to analyze.');
    return;
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  const sections: string[] = [
    `# Test Failure Analysis\n\n${failures.length} failing or flaky test(s) found in \`${reportPath}\`.\n`,
  ];

  for (const failure of failures) {
    let analysis: Analysis;
    let source: 'llm' | 'heuristic';

    if (apiKey) {
      try {
        analysis = await llmAnalysis(failure, apiKey);
        source = 'llm';
      } catch (e) {
        console.error(`LLM analysis failed for "${failure.title}", falling back to heuristic:`, e);
        analysis = heuristicAnalysis(failure);
        source = 'heuristic';
      }
    } else {
      analysis = heuristicAnalysis(failure);
      source = 'heuristic';
    }

    sections.push(toMarkdown(failure, analysis, source));
  }

  const outputPath = outputPathArg ?? path.join(path.dirname(reportPath), 'failure-analysis.md');
  await fs.writeFile(outputPath, sections.join('\n'), 'utf-8');

  console.log(`Wrote analysis for ${failures.length} failure(s) to ${outputPath}`);
}

main();
