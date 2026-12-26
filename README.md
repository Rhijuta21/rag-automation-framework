# RAG Automation Framework

[![PR Checks](https://github.com/Rhijuta21/rag-automation-framework/actions/workflows/pr-checks.yml/badge.svg)](https://github.com/Rhijuta21/rag-automation-framework/actions/workflows/pr-checks.yml)
[![E2E Tests](https://github.com/Rhijuta21/rag-automation-framework/actions/workflows/e2e-tests.yml/badge.svg)](https://github.com/Rhijuta21/rag-automation-framework/actions/workflows/e2e-tests.yml)
[![Nightly Regression](https://github.com/Rhijuta21/rag-automation-framework/actions/workflows/nightly-regression.yml/badge.svg)](https://github.com/Rhijuta21/rag-automation-framework/actions/workflows/nightly-regression.yml)
![Java](https://img.shields.io/badge/Java-17-orange)
![Selenium](https://img.shields.io/badge/Selenium-4-43B02A)
![Playwright](https://img.shields.io/badge/Playwright-1.49-2EAD33)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6)
![AnythingLLM](https://img.shields.io/badge/Target-AnythingLLM-5751E7)
![License](https://img.shields.io/badge/License-MIT-blue)

A dual-stack (Selenium Java + Playwright TypeScript) QA automation
framework built against **AnythingLLM**, a real, self-hosted,
open-source RAG (Retrieval-Augmented Generation) application -- not a
toy mock, and running a genuinely local, CPU-only LLM (AnythingLLM's own
built-in Lemonade engine) with zero paid API dependency anywhere in the
pipeline. It covers six full RAG workflows end-to-end, a dedicated REST
API test suite, a shared SQLite database-validation layer, a fully
automated idempotent provisioning pipeline, CI/CD, and a small
AI-assisted failure-triage tool.

Every design decision and every bug in here is real -- found by reading
AnythingLLM's own source, reproducing failures live against a running
container (including capturing real network/WebSocket traffic to
diagnose a genuinely non-deterministic agentic chat path), and fixing
root causes, not by guessing. The full story of each one is in
[`docs/interview-preparation/`](docs/interview-preparation/).

## Why AnythingLLM

MIT licensed, purpose-built as a document-RAG app (not a general chat UI
with RAG bolted on), a single-container footprint (its official image
runs the whole app plus a built-in local LLM engine -- no separate
Ollama container, no multi-service stack), a genuine 3-tier RBAC model,
and a real relational SQLite schema -- confirmed via its own public
Prisma schema file, not assumed. Research also considered and ruled out
Open WebUI (a post-v0.6.6 licensing wrinkle -- a mandatory branding
clause, not cleanly OSI-approved), Onyx (an oversized, 7+ container
enterprise-connector-search tool), RAGFlow (heaviest infra footprint --
Elasticsearch/MySQL/MinIO), Verba (archived by Weaviate, no relational
database), LibreChat (MongoDB as its primary store), and Quivr (its
current repo has pivoted away from document-chat RAG entirely).

## The six workflows

| # | Workflow | What it proves |
|---|----------|-----------------|
| 1 | Onboarding & Authentication | A real user can be created, logs in through the real web UI (handling a genuine first-login "Recovery Codes" modal), and signs out |
| 2 | Document Upload & Embedding | Confirmed live: upload alone only STAGES a document -- it's genuinely unqueryable until a separate embed call links it into the workspace's vector store |
| 3 | Chat Q&A & Citation Verification | A grounded question returns the correct answer AND cites the correct source document, confirmed via the deterministic, non-agentic chat API |
| 4 | Workspace Permissions & Sharing | Workspace membership is a real access-control boundary, confirmed via a genuine per-user session, not just a UI filter |
| 5 | Admin Content & System Management | Removing a document purges it from vector search, not just the document list; an issued API key is a real, independent credential |
| 6 | Programmatic API-Driven Workflow | The entire upload-embed-ask-cite pipeline, driven purely through `/v1/*` REST calls, no browser at all |

Each workflow is implemented **twice**, independently, in both stacks --
not to double the code for its own sake, but because building the same
assertion in two different tools surfaced a real bug in one tool's
locator strategy (an XPath `text()` predicate silently matching nothing)
that the other tool's different matching approach didn't share (see
[doc 03](docs/interview-preparation/03-test-framework-architecture.md)).

This project also found and worked around a genuinely non-deterministic
behavior in AnythingLLM's own agentic chat framework -- a tool-calling-
capable model can sometimes choose to invoke a "web-browsing" tool
instead of answering from already-correctly-retrieved document context.
Confirmed live by capturing the real WebSocket traffic; every
deterministic correctness assertion in this suite routes through the
plain, non-agentic chat API instead, confirmed to never invoke tools
(see [doc 02](docs/interview-preparation/02-playwright-fundamentals.md)).

## Architecture

```mermaid
flowchart TB
    subgraph Target["Target Application (official Docker image)"]
        AnythingLLM["AnythingLLM + built-in Lemonade LLM engine"]
        SQLite[("SQLite")]
        AnythingLLM --- SQLite
    end

    Provision["provision-anythingllm.mjs\nmulti-user, onboarding, LLM config + model download, fixtures -- all pure REST"]
    Provision --> AnythingLLM

    subgraph Stacks["Two independent test stacks"]
        Selenium["selenium-java\nSelenium 4 + TestNG"]
        Playwright["playwright-typescript\nPlaywright + fixtures"]
    end

    API["api-tests\nREST only, no browser"]
    DB["database-validation\nground-truth DB assertions"]
    AI["ai-agentic-testing\nfailure triage"]

    Selenium --> AnythingLLM
    Playwright --> AnythingLLM
    API --> AnythingLLM
    Selenium --> DB
    Playwright --> DB
    DB -. docker cp db/-wal/-shm .-> SQLite

    CI["GitHub Actions\npr-checks / e2e-tests / nightly-regression"]
    CI --> Selenium
    CI --> Playwright
    CI --> API
    CI --> AI
```

## Tech stack

| Layer | Tooling |
|---|---|
| Selenium stack | Java 17, Selenium 4, TestNG, Maven, REST Assured, `sqlite-jdbc`, WebDriverManager |
| Playwright stack | TypeScript, Playwright Test, custom `AnythingLLMApiClient` fixture |
| Target application | [AnythingLLM](https://github.com/Mintplex-Labs/anything-llm) (MIT), embedded Lemonade LLM engine, SQLite |
| Database validation | Shared ground-truth layer (`database-validation/`), `node:sqlite` (TS) / `sqlite-jdbc` (Java) over a `docker cp`'d snapshot |
| API testing | Dedicated `api-tests/` suite against AnythingLLM's real public REST surface (no browser) |
| AI agentic testing | `ai-agentic-testing/` -- Playwright JSON report → root-cause markdown, LLM-optional |
| CI/CD | GitHub Actions -- fast PR gate, full E2E gate, scheduled cross-browser regression |

## Repository layout

```
docker/                      docker-compose.yml + provision-anythingllm.mjs (multi-user, onboarding, LLM config, fixtures -- all REST)
selenium-java/                Selenium 4 + TestNG stack, Workflows 1-6
playwright-typescript/        Playwright stack, Workflows 1-6
api-tests/                    Dedicated REST test suite (no browser)
database-validation/          Shared ground-truth DB assertions (db.ts + DbHelper.java), imported by the TS projects
ai-agentic-testing/            AI-assisted Playwright failure triage
.github/workflows/            CI/CD pipelines
docs/interview-preparation/    13 docs -- the real decisions and bugs behind this project
```

## Getting started

Requires Docker Desktop, Node.js 22+, and JDK 17+.

```bash
# 1. Start AnythingLLM (official image, no custom build needed)
docker compose -f docker/docker-compose.yml up -d --wait --wait-timeout 120

# 2. Provision it -- multi-user mode, onboarding, LLM engine + model download, fixtures, API key
node docker/provision-anythingllm.mjs

# 3. Install JS dependencies (workspaces: playwright-typescript, api-tests, database-validation)
npm ci

# 4. Run the Playwright workflow suite (chromium)
cd playwright-typescript && npx playwright test --project=chromium

# 5. Run the API suite
cd ../api-tests && npx playwright test

# 6. Run the Selenium Java workflow suite
cd ../selenium-java && mvn test
```

AnythingLLM: http://localhost:3001

Note: provisioning downloads a real ~1GB model on first run (no paid API
key required, but it does take real time and bandwidth) -- see
[doc 07](docs/interview-preparation/07-cicd-for-test-automation.md) for
the accepted cost tradeoff this represents.

## CI/CD

Three workflows, each answering a different question at a different cost
(full reasoning in [doc 07](docs/interview-preparation/07-cicd-for-test-automation.md)):

- **`pr-checks.yml`** -- TypeScript type-check + Maven compile, no Docker, under a minute, on every push/PR.
- **`e2e-tests.yml`** -- all six workflows in both stacks, plus the REST API and DB-validation suites, chromium-only, on every push/PR.
- **`nightly-regression.yml`** -- the full Playwright Chromium/Firefox/WebKit matrix and both Selenium browsers, scheduled daily, plus AI-assisted failure triage over anything that failed.

## Interview preparation

[`docs/interview-preparation/`](docs/interview-preparation/) -- 13 docs,
every answer grounded in something this project actually built or
debugged (a confirmed two-step upload/embed pipeline that silently fails
retrieval if you skip the second call, a container-boot race in the
embedded LLM engine diagnosed via container logs, a genuinely non-
deterministic agentic chat path diagnosed by capturing real WebSocket
traffic), not generic interview boilerplate.

## Copyright and attribution

This repository contains only this project's own test-automation code.
AnythingLLM itself (MIT, © Mintplex Labs) runs as an external container
dependency, pulled from its own official Docker Hub image and never
vendored into this repo.

## License

MIT -- see [LICENSE](LICENSE).
