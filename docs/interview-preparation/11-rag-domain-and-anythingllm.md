# RAG/AnythingLLM Domain Knowledge

Grounded in the six workflows this project automated (1: Onboarding &
Authentication, 2: Document Upload & Embedding, 3: Chat Q&A & Citation
Verification, 4: Workspace Permissions & Sharing, 5: Admin Content &
System Management, 6: Programmatic API-Driven Workflow) and AnythingLLM's
actual confirmed behavior, not assumptions from its documentation (which
is thin on several of these points).

---

**Q1. Why was AnythingLLM selected as the RAG target application over alternatives (Open WebUI, Onyx, RAGFlow, Verba, LibreChat, Quivr, Khoj), and what did the research process actually rule out?**

MIT licensed, purpose-built as a document-RAG app rather than a general
chatbot with RAG bolted on, a single-container footprint (versus several
alternatives' 5-7-container stacks), a genuine 3-tier RBAC model, and a
real relational SQLite/Postgres schema. Ruled out specifically: Open
WebUI (its post-v0.6.6 license adds a mandatory branding clause and
isn't cleanly OSI-approved), Onyx (an enterprise-connector-search tool,
7+ containers, 16-32GB RAM recommended -- oversized and off-theme),
RAGFlow (heaviest infra footprint -- Elasticsearch/MySQL/MinIO), Verba
(archived by Weaviate, no relational database), LibreChat (MongoDB as
primary store, a weaker fit for a relational DB-validation layer), Quivr
(its current repo has pivoted away from document-chat RAG entirely).

**Q2. What does "RAG" actually mean in terms of the concrete, confirmed request flow this project tested, end to end?**

Retrieval-Augmented Generation: a document is chunked and embedded into
a vector store at upload+embed time; a user's question is itself
embedded and compared against those stored vectors (vector search,
confirmed live via `/v1/workspace/:slug/vector-search` returning scored
results); the top-matching chunks are injected as context into the
prompt sent to the LLM; the LLM's response is returned alongside the
`sources` that were actually used -- confirmed end to end by uploading a
document with an otherwise-unknowable fictional fact, asking about it,
and verifying both the correct answer AND the correct citation appear.

**Q3. Describe the two-step upload/embed pipeline this project confirmed, and why it matters architecturally rather than being just an implementation detail.**

`POST /v1/document/upload` stages a document (text extraction, chunking
preparation) into a global document library; it is NOT yet linked to any
workspace's vector store. A SEPARATE `POST /v1/workspace/:slug/update-
embeddings` call, passing the document's own `location` field, is what
actually performs embedding and links it into that specific workspace.
This matters architecturally because it means a single uploaded document
CAN be shared/embedded across multiple workspaces independently (each
workspace decides what to embed from the shared library), rather than
upload being an all-or-nothing, workspace-locked operation.

**Q4. What real, confirmed distinction does this project's Workflow 4 draw between Admin, Manager, and Default roles, verified how?**

Confirmed by creating one of each role and comparing real login
responses directly: a Default user sees only workspaces they're an
explicit member of (confirmed via a real per-user JWT session, not
inferred); a Manager's permissions include `documents.manage` and
`workspaces.members` but specifically NOT `aiProviders.manage` or
`apiKeys.manage` -- manages content, not system-level LLM/vector-DB
configuration; an Admin has both. Workspace MEMBERSHIP itself is a real
access-control boundary (confirmed: an outsider's own session genuinely
cannot see a workspace they weren't added to), not merely a UI filter
layered on top of otherwise-unrestricted data access.

**Q5. What is the "embedded Lemonade" LLM engine, confirmed how, and why does this project use it instead of an external Ollama container (the more commonly-documented self-hosting pattern)?**

A built-in LLM engine (Lemonade, running llama.cpp) that runs entirely
INSIDE the AnythingLLM container itself when `ENABLE_BUILT_IN_LLM=true`
is set -- confirmed via container logs ("lemond started on port
13355") and via `docker exec curl` against its own internal API. Chosen
over a separate Ollama container specifically because it eliminates an
entire second service from the provisioning pipeline (no separate
container to orchestrate, no cross-container networking to configure),
simplifying CI reproducibility at the cost of the model needing to be
downloaded fresh in every CI run (no cross-run caching configured).

**Q6. Describe the real, confirmed similarity-threshold filtering behavior this project verified, and why it matters for Workflow 3's "irrelevant query" test.**

Each workspace has a `similarityThreshold` setting (confirmed via the
workspace-creation API response: `0.25` by default). A genuinely
unrelated query (asking about a nonexistent country's capital city,
against fixture documents about two specific fictional companies)
returns ZERO vector-search results, not a low-scoring but still-returned
match -- confirmed live via a direct `vector-search` call before trusting
the assumption. This matters because it proves the retrieval layer
genuinely FILTERS by relevance rather than always returning its
top-N nearest neighbors regardless of how distant they actually are.

**Q7. What's the real, confirmed separation this project found between "onboarding complete" and "multi-user mode enabled," and why does it matter for automating a real admin-setup flow?**

Confirmed live: `POST /api/system/enable-multi-user` creates the admin
account and flips multi-user mode on, but the web client's own
`PrivateRoute` check calls a GENUINELY SEPARATE endpoint,
`System.isOnboardingComplete()` (`GET /api/onboarding`), and redirects
to an onboarding wizard if that flag is false -- regardless of
multi-user mode's own state. A provisioning script that only called
`enable-multi-user` would correctly create an admin account via the API,
yet every UI-driven test would still hit the onboarding wizard instead
of a real login page, because the TWO flags are tracked independently by
the application.

**Q8. Describe the real, confirmed non-determinism this project found specific to using a tool-calling-capable model (Qwen3) for RAG chat via the UI, and how the test suite's design works around it rather than "fixing" it.**

AnythingLLM's web UI routes chat through an agentic framework by
default, and a tool-calling-capable model can choose to invoke a
"web-browsing" tool instead of just answering from already-correctly-
retrieved document context -- confirmed live by capturing the actual
WebSocket stream and finding a literal tool-invocation message. This
isn't a bug to "fix" in the traditional sense (the model genuinely has
tool-calling ability, and the agent framework genuinely offers it tools)
-- the test suite instead routes all deterministic correctness
assertions through the plain, non-agentic `/v1/workspace/:slug/chat` API
endpoint, confirmed to never invoke tools, while still exercising the
real agentic UI path for pure interaction testing.

**Q9. What does AnythingLLM's own database schema reveal about how a chat exchange's citation data is actually stored, confirmed how?**

Confirmed via a direct query against a real persisted row:
`workspace_chats.response` is a JSON STRING containing
`{text, sources: [{title, ...}], attachments, type, metrics}` -- the
citation data (which document(s) were actually used) is stored
PERMANENTLY alongside the answer itself, not derived after the fact or
only available transiently in the original API response. This means a
chat exchange's full provenance (what was asked, what was answered,
what was cited) is independently auditable from the database alone,
without needing to have captured the original API response.

**Q10. If a hiring manager asked "what's the most surprising thing you learned about how a real RAG application actually works, versus how you assumed it would," what's this project's concrete answer?**

That "upload a document" and "the document is usable for retrieval" are
genuinely TWO separate operations in AnythingLLM's own design, not one
atomic action -- confirmed live, an uploaded-but-unembedded document
returns a literal "No embeddings found for this workspace" on vector
search, with no indication from the upload response itself that a
further step was required. The practical surprise: a naive integration
(upload, then immediately assume the document is queryable) would
silently fail in a way that looks like a retrieval bug but is actually a
missing step in the caller's own integration -- exactly the kind of
two-call pipeline a real engineer integrating against this API would
need to discover and handle correctly, which this project's Workflow 2
exists specifically to prove and document.
