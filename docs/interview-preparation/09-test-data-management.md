# Test Data Management

Grounded in `test-data/userFactory.ts` / `AccountFactory.java`, the two
fixture documents `provision-anythingllm.mjs` embeds once, and the
per-test fixture documents individual workflow tests upload themselves.

---

**Q1. Why does `provision-anythingllm.mjs` embed exactly TWO fixture documents in the shared workspace, each about a different fictional company, rather than one?**

Two independent documents let `Workflow3`'s citation-accuracy test prove
a SPECIFIC question gets answered FROM the right document and does NOT
cite the WRONG one -- `expect(sources).toContain('zenith-robotics.txt')`
paired with `expect(sources).not.toContain('lumen-foods.txt')`. A single-
document fixture could only prove "the right document got cited," never
"and not some other, unrelated one" -- the second document exists
specifically to make the negative assertion meaningful.

**Q2. Why does `randomAccount()`/`AccountFactory.randomAccount()` generate a fresh, randomly-named user account per test rather than every test sharing a small pool of fixed accounts?**

Several workflows mutate account-scoped state directly (workspace
membership, role), and the API suite runs `fullyParallel: true` --
a shared fixed account would let one test's state changes bleed into
another concurrently-running test's assertions. A fresh, randomly-named
account per test, created and torn down independently, means each
test's state is provably isolated regardless of execution order or
concurrency.

**Q3. Describe the real, confirmed reason per-test-generated fixture documents (e.g., "Orion Analytics," "Aurora Logistics," "Vantage Robotics," "Meridian Textiles") all use fictional company names with plausible but entirely made-up facts.**

Using genuinely fictional entities with specific, made-up numeric facts
(a lift capacity, a revenue figure, a depot count, an employee count)
means the model's answer can be checked for an EXACT expected value
(`expect(answer).toContain('6')` for "6 acres per hour") with zero risk
of the model's own pre-existing training knowledge supplying a
plausible-but-wrong answer from a REAL company of a similar name -- the
only way the model could produce the correct number is by actually
retrieving and using the test's own uploaded document.

**Q4. Why does this project's test-data strategy deliberately avoid documents whose correct answer could plausibly be produced by the model's general knowledge alone?**

If a fixture question had a real-world answer the model might already
"know" from training (e.g., a real company's real revenue figure), a
test could pass even if retrieval/citation were completely broken --
the model would just answer from memory, and the test would wrongly
read that as proof the RAG pipeline works. Fictional entities with
specific, otherwise-unknowable facts make a correct answer possible ONLY
via successful retrieval, which is the actual thing these tests need to
prove.

**Q5. What specific per-test cleanup risk does `Workflow2`'s file-upload test's temp-file handling address, and why is the fix "best-effort, not guaranteed"?**

Confirmed live (Windows specifically): deleting a temp file immediately
after the browser's `setInputFiles()` upload can throw `EBUSY` because
the browser process may still hold the file handle open briefly. The fix
adds a short wait, then wraps the delete in a try/catch that swallows a
failure -- deliberately NOT guaranteed to succeed, because the test's
actual pass/fail criteria don't depend on the OS temp file being
deleted, only on the document-upload pipeline the test is really about;
failing the whole test over a cosmetic cleanup step would be the wrong
tradeoff.

**Q6. Why does this project's API-only test suite (`rest-documents.spec.ts`) accept leaving behind one small orphaned document (from its "uploading to a non-existent workspace" test) rather than engineering a cleanup path for it?**

The only available cleanup mechanism confirmed for the global document
library (`DELETE /v1/document/remove-folder`) operates on an entire
FOLDER, not individual documents -- and the default upload folder
("custom-documents") also holds the project's own shared fixture
documents. Using that endpoint to clean up one small orphaned test file
risks deleting shared fixtures other tests depend on, a disproportionate
and genuinely risky cleanup action for one harmless leftover text file
-- a deliberate, documented decision to accept minor test debris over a
destructive cleanup path.

**Q7. Describe the actual difference in test-data lifecycle between the DB-validation snapshot files (`anythingllm-snapshot.db`/`-wal`/`-shm`) and the real AnythingLLM fixtures (the fixture workspace's two documents, test-generated accounts).**

The snapshot files are EPHEMERAL, regenerated fresh on every `DbHelper`/
`db.ts` query call via a new `docker cp` -- they're not test data in
their own right, just a point-in-time copy used to run one or a few
queries before being overwritten by the next copy. The real fixtures
live INSIDE the running AnythingLLM container/database and persist
across a test's lifetime (created in setup, asserted against, torn down
in cleanup) -- genuinely different lifecycles that happen to both be
called "test data" loosely.

**Q8. Why does `.gitignore` need to explicitly cover the DB snapshot files (`*.db`, `*.db-wal`, `*.db-shm`) specifically, beyond the generic `node_modules`/`target` entries?**

These files are generated as a BYPRODUCT of running `db-validation.spec.
ts`/`DbValidationTest.java` locally (each query call does a fresh
`docker cp`) -- without an explicit ignore rule, a developer who ran the
DB-validation suite locally even once would see these binary snapshot
files show up as untracked changes in every subsequent `git status`,
and accidentally committing a snapshot of real (if test) database state
is exactly the kind of incidental artifact that shouldn't end up in
version control.

**Q9. What real credential-handling decision does this project's `config.ts`/`ConfigReader.java` encode, and what mistake does it specifically avoid repeating?**

Neither file commits a real, working admin password or API key as a
fallback default -- `adminApiKey: process.env.ANYTHINGLLM_ADMIN_API_KEY
?? ''`, an empty string, not a real value. This directly avoids a
mistake made (and then caught and fixed) earlier in this same portfolio
of projects, where a real, working admin credential was initially
committed as a convenient local-dev fallback default before being
identified as a credential-hygiene problem and removed in favor of
requiring the real value to come from an environment variable, set by
the provisioning script's own output.

**Q10. What would be LOST if this project's test-data factories used a fixed, restarting-every-run sequence instead of genuine randomness for usernames/workspace names?**

A fixed sequence (e.g. always starting from `user1` on every run) would
collide directly with leftover state from a PREVIOUS run that failed to
clean up -- a run that crashed before deleting `user1` would leave it
existing, and the next run's `user1` would then collide with it instead
of being independent. It also matters for the API suite's
`fullyParallel: true` execution: multiple concurrently-running tests
calling the factory at the same moment need names that don't collide
with EACH OTHER either, which only genuine per-call randomness
guarantees without coordinating a counter across workers.
