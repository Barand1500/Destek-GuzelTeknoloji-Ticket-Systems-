# Personnel Feedback Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans; isolated frontend work may use superpowers:dispatching-parallel-agents. No commits or production deployment requested.

**Goal:** Complete the approved personnel-rating feature across persistence, delivery, customer pages and reports.

**Architecture:** Conversation-locked transactions create and submit one TicketFeedback per conversation. Existing persistent outbound queue handles integration delivery; frontend uses public token and authenticated owner endpoints, and scoped report endpoints.

**Tech Stack:** Prisma/MySQL, Express/Zod, React/React Query, existing CSS/Lucide, Node tests/Playwright.

**Spec:** `docs/superpowers/specs/2026-12-05-personnel-feedback-design.md`

## Global Constraints

- Preserve unrelated dirty changes. No live customer messages, commits, destructive migration, or deployment.
- One primary assignee snapshot, seven days, integer stars 1–5, optional comment max 2000.
- Token possession permits public voting, not identity verification; panel requires exact customer ownership.

## Review Focus

- Concurrent public/panel submissions and reopen races use the same conversation lock.
- Reassignment and reopened/resolved transitions must not duplicate invitations or transfer scores.
- Deleted customer/ticket, invalid token and expired links expose no private data.
- Scope and exclusions apply to counts/distributions, not only table rows.
- Outbound failures persist; HTTP status updates do not await external services.

### Task 1: Backend and database

Files: schema, additive SQL migration, feedback policy/service/routes, conversation update hook and permission middleware.
Interfaces: public `/public/feedback/:token`, customer `/feedback/conversations/:id`, reports `/feedback/reports`, exclusion PATCH `/feedback/reports/:id/exclude`.

- [x] Write failing policy tests; add model and seven-day/recipient policy.
- [x] Add transaction-safe creation, submission, reports, exclusion and queue association.
- [x] Add real database tests for transitions/concurrency/ownership/scope/exclusion/delivery; run migration on verified local DB only.

### Task 2: Frontend

Files: feedback components/routes, Tickets.tsx, Reports.tsx and focused e2e tests.

- [x] Connect public route and owner panel; handle authoritative terminal states.
- [x] Add report tab, server pagination/filtering, team aggregates and person distribution/comments.
- [x] Verify phones/desktop, both themes and permission/error cases with mocked e2e.

### Task 3: Integration and delivery readiness

- [x] Run focused backend suite, existing affected tests, both builds and diff checks.
- [x] Review against spec and inspect screenshots. Add deployment migration instructions.
- [x] Document actual verification and any external provider prerequisites; never claim live deployment.

## Verification and review

- Policy/delivery tests first failed with missing modules, then passed after implementation.
- Focused backend and existing channel-integration tests: 19 passed. Includes real MySQL persistence/concurrent submissions and mocked SMTP/SMS/WhatsApp dispatch, with far-future fixture jobs so development workers cannot send test messages.
- Frontend and backend production builds passed. Vite retains its existing large-bundle advisory.
- Final combined customer/preview/report Playwright run: 16 passed.
- Independent read-only review caught plaintext outbox invitation storage and inaccurate WhatsApp window inference; fixed with AES-256-GCM envelope and exact-recipient inbound-event correlation, with tests.
- Public and report screenshots inspected at desktop and narrow phones in both themes.
- Local migration applied; status reports no pending migrations. Interrupted test setup fixtures were removed by their verified fixture IDs.
- An existing broader reports e2e assertion still expects `0` where unrelated preexisting credit changes render `0 kredi`; this assertion was not changed. Focused feedback tests cover report integration separately.
- Deployment/provider prerequisites documented in `docs/personnel-feedback.md`. No remote deployment or real provider delivery claimed.
