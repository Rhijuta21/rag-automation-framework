# Interview Preparation

Thirteen documents, question-and-answer pairs, every answer grounded in
something this specific project actually does, builds, or debugged --
not generic interview boilerplate. Where a question references a real
bug or decision, it names the exact file and mechanism, so an answer can
be followed up with "show me" and still hold up.

1. [Selenium WebDriver Fundamentals](01-selenium-webdriver-fundamentals.md)
2. [Playwright Fundamentals](02-playwright-fundamentals.md)
3. [Test Framework Architecture](03-test-framework-architecture.md)
4. [Page Object Model & Design Patterns](04-page-object-model-and-design-patterns.md)
5. [API Testing](05-api-testing.md)
6. [Database Testing & Validation](06-database-testing-and-validation.md)
7. [CI/CD for Test Automation](07-cicd-for-test-automation.md)
8. [Cross-Browser Testing](08-cross-browser-testing.md)
9. [Test Data Management](09-test-data-management.md)
10. [Debugging & Flaky Test Troubleshooting](10-debugging-and-flaky-tests.md)
11. [RAG/AnythingLLM Domain Knowledge](11-rag-domain-and-anythingllm.md)
12. [AI in Test Automation](12-ai-in-test-automation.md)
13. [Project Walkthrough & Behavioral Questions](13-project-walkthrough-and-behavioral.md)

## How to use this

If you're prepping for an interview about this project specifically,
read 13 first (the 30-second summary and STAR stories), then whichever
topic docs match the role's emphasis -- 1/2/4 for a hands-on automation
engineer role, 3/7 for a framework/infrastructure-leaning role, 6/9/10
for a role emphasizing debugging rigor, 11 for anything domain/AI-
application-specific, 12 if AI tooling is explicitly in scope.

If you're using this as a template for documenting your own project the
same way: the format each doc follows is deliberate -- every answer cites
the specific file, mechanism, or bug it's grounded in, because "we had a
flaky test and fixed it" is forgettable, but "an XPath `text()` predicate
silently matches nothing when a button's label is wrapped in a child
span -- here's the exact fix and why Playwright's accessible-name
matching didn't have the same problem" is something you can actually
defend under follow-up questions.
