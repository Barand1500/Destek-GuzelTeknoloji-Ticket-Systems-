# Ticket Rating Screen Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. No delegation or commits are requested.

**Goal:** Prepare the customer-facing personnel rating screen without enabling live messages or votes.

**Architecture:** A presentation component accepts ticket context, authoritative availability state and an asynchronous submit callback. A development-only route provides clearly labeled fixtures. No production API is invented.

**Tech Stack:** React, TypeScript, existing CSS tokens, Lucide React, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-05-ticket-rating-screen-design.md`

## Global Constraints

- Preserve existing workspace edits and the existing design system.
- One rating targets the assignee at resolution, regardless of other contributors.
- No live messages, database changes or production preview route.

## Review Focus

- Native radio keyboard behavior and visible focus.
- Pending submit prevents duplicates; failure preserves the draft.
- Expired, invalid, reopened and previously answered states never offer a form.
- Long subject/person names wrap without horizontal overflow.
- Preview is visibly labeled and unavailable in production.

### Task 1: Customer screen and preview

**Files:** `frontend/src/features/feedback/TicketRatingScreen.tsx`, `ticket-rating.css`, `TicketRatingPreview.tsx`, `frontend/src/main.tsx`, `e2e/ticket-rating-screen.spec.ts`.

**Interfaces:** `TicketRatingScreen` accepts `state`, optional `context`, `onSubmit({ rating, comment }): Promise<void>` and optional `onRetry`. It renders no customer identity or conversation contents.

- [x] Write Playwright coverage for keyboard selection/submission, errors, terminal states and responsive themes.
- [x] Run the first test and confirm the missing screen fails.
- [x] Implement the screen and development-only fixture route.
- [x] Run the focused tests, frontend TypeScript, build and diff checks; inspect screenshots.

## Verification results

- Initial screen test failed because the preview did not exist; final suite: 8 passed.
- Frontend TypeScript: no errors. Production build: passed, existing large-bundle warning remains.
- `git diff --check`: clean. Preview text and route absent from production JavaScript.
- Inspected dark mobile and light desktop screenshots. Self-reviewed the screen and two-line route change.
- No database, delivery or report integration was implemented in this screen-only step.
