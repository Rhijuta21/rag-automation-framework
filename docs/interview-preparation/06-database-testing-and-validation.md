# Database Testing & Validation

Grounded in `database-validation/` -- a shared, ground-truth SQLite
validation layer (`db.ts` / `DbHelper.java`) querying a real snapshot of
AnythingLLM's own database, not a mock.

---

**Q1. What database does AnythingLLM actually use, confirmed how, and why does this project copy the file out of the container rather than querying in place?**

SQLite, at `/app/server/storage/anythingllm.db` inside the container --
confirmed by listing the storage directory directly. The container has
no JVM and no `sqlite3` CLI at all (confirmed directly: both fail with
"command not found" when attempted inside the running container), so
there's no way to query it from inside the container. The fixture copies
the file out via `docker cp` (plus `-wal`/`-shm` sidecar files,
best-effort, in case WAL mode is active at snapshot time) and queries
the LOCAL copy on the host via `node:sqlite` (TypeScript) or
`sqlite-jdbc` (Java).

**Q2. Describe the real, confirmed shape of the `workspace_chats.response` column, and why it had to be confirmed via a live query rather than inferred from the Prisma schema alone.**

The Prisma schema declares `response` as a plain `String` column --
it says nothing about the JSON structure actually written into that
string. A live query against a real persisted chat exchange revealed the
actual shape: `{text, sources: [{title, ...}], attachments, type,
metrics}`. This confirmed (and corrected) an initial assumption that the
answer field might be named `textResponse` (matching the live API
response's own field name) -- the PERSISTED shape uses `text` instead,
a genuinely different key than what the API returns to a caller in the
same moment.

**Q3. Why does `getWorkspaceMemberUsernames()` join THREE tables (`workspace_users`, `users`, `workspaces`) rather than querying `workspace_users` alone?**

`workspace_users` only stores numeric `user_id`/`workspace_id` foreign
keys (confirmed via the Prisma schema) -- it has no username or slug
columns of its own. The join reconstructs the human-readable identifiers
(`username`, matched against the workspace's `slug`) a test actually
wants to assert on, rather than requiring the test to look up and
compare raw numeric IDs, which would be both less readable and more
fragile (IDs aren't stable/predictable the way a slug or username is).

**Q4. What's the real, confirmed distinction between `getWorkspaceDocumentCount()` increasing and a document merely being UPLOADED, and why does the DB-validation test for this specifically call `embedDocuments()` first?**

`workspace_documents` rows are only created once a document is actually
EMBEDDED into a workspace (confirmed live: the count stayed at 0 after
upload alone, and only became 1 after the explicit `update-embeddings`
call) -- this table tracks the workspace's real vector-store-linked
document set, not a staging-area document list. The test deliberately
checks the count BEFORE calling `embedDocuments()` (expecting 0) and
AFTER (expecting 1), proving the DB-level effect of the upload-vs-embed
distinction this project confirmed at the API layer too.

**Q5. Why does `DbHelper.query()` in Java manually map `ResultSet` columns into a generic `Map<String, Object>` rather than mapping to typed row classes per query?**

Each query in this project returns a different, often ad-hoc shape (a
single count, a joined username list, a two-column prompt/response pair)
-- a generic map-based row representation avoids needing a dedicated
typed class for every single query shape, while the few methods that DO
benefit from a typed return (`PersistedChat`, with named `prompt`/
`response` fields) still wrap the generic query result in a small typed
class at the call site, giving callers type safety where it's actually
useful without over-engineering every query's return type.

**Q6. Describe the actual difference in how the TypeScript and Java DB-validation layers handle SQL parameterization, and why this specific inconsistency is an honest tradeoff rather than an oversight.**

The TypeScript `db.ts` uses real parameterized queries (`db.prepare(sql)
.all(...params)`), while the Java `DbHelper.java` builds query strings
via direct concatenation with a basic `escape()` helper (doubling single
quotes). This is a real, acknowledged inconsistency -- parameterized
queries are the better practice and should be preferred -- but the SQL
injection risk here is specifically bounded: every value interpolated
comes from this project's OWN test-generated data (randomly-generated
usernames/workspace names), never from untrusted external input, making
this a lower-stakes shortcut in a test-only, locally-scoped tool rather
than a production-code vulnerability.

**Q7. What does the chat-persistence DB-validation test prove that the equivalent API-level test (`rest-chat.spec.ts`) does NOT prove?**

The API-level test confirms the SERVER'S HTTP RESPONSE contains the
right answer and citation at the moment of the call. The DB-validation
test confirms the server's OWN PERSISTENCE LAYER actually wrote that
same correct data to permanent storage -- a genuinely different claim.
A bug where the correct answer is returned to the caller but a stale,
truncated, or differently-formatted version gets saved to the database
would pass the API-level test while failing the DB-validation test,
which is exactly the gap this second layer of assertion exists to close.

**Q8. Why do none of this project's DB-validation assertions ever WRITE directly to the database, only read?**

Every assertion needs to confirm that AnythingLLM's OWN API/UI code path
produced a given piece of persisted state -- if the DB layer could also
WRITE, a test could in principle pass by having written the very value
it then "confirms" exists, which would prove nothing about whether the
application's real code paths work correctly. Keeping the DB layer
strictly read-only means every passing assertion is a genuine, external
confirmation of what AnythingLLM itself did, not a circular check of the
test's own setup.

**Q9. Describe the confirmed relationship between `Workflow3`'s citation-accuracy test and the schema fact that `workspace_chats` has a `thread_id` column with "no relation to prevent whole table migration" (per the Prisma schema's own comment).**

`getLastChatForWorkspace()` queries by `workspaceId` alone (via the
`workspaces` join), not by `thread_id` -- meaning it would retrieve the
most recent chat row for a workspace REGARDLESS of which thread (if any)
it belongs to. This is a deliberate scope choice: this project's chat-
correctness assertions all go through the plain, non-thread-scoped
`/v1/workspace/:slug/chat` API endpoint (confirmed live to not create a
thread), so `thread_id` is simply null/irrelevant for every row this
project's own tests produce -- the query doesn't need to filter on a
column its own test data never populates meaningfully.

**Q10. If asked "how do you know your database assertions aren't just checking that your OWN test code worked, rather than that AnythingLLM itself behaved correctly" -- what's this project's concrete answer?**

Every DB-validation test asserts on state produced by a REAL AnythingLLM
API call (a real user creation, a real workspace-membership assignment,
a real document embed, a real chat completion) -- never on state the
test itself wrote directly to the database. The DB layer only READS; it
can't produce a false positive by having written the value it's then
confirming exists, because it never writes anything at all. A test
passing therefore specifically confirms AnythingLLM's OWN API call
produced the expected persisted state, not that the test's own setup
code did.
