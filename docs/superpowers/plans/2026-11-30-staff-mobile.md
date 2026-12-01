# Staff mobile workspace plan

**Goal:** Apply the selected compact mobile list pattern across the main staff workspace: dashboard, staff activity, inbox, customers, users, phone support and files.

**Design:** Retain desktop tables and existing permissions, mutations and routes. Reduce mobile header height while keeping search accessible. Keep primary record information visible; reveal secondary fields on demand. Place filters behind a toggle and preserve sorting controls. Check all seven main screens with realistic records, long labels, both themes and phone widths.

- [x] Add a staff-only responsive scope and compact header.
- [x] Adapt inbox rows, sorting, filters and detail disclosures.
- [x] Adapt customer and user lists, preserving status switches, record navigation and permission-controlled actions.
- [x] Check dashboard, staff activity, phone support and files; correct concrete mobile issues.
- [x] Verify phone/tablet/desktop layouts, disclosures, filtering, sorting, keyboard navigation and dialogs. Run frontend TypeScript and focused regression tests.

**Validation:** Five staff browser tests passed: both theme matrices for main screens and compact lists, plus read-only staff access. The matrices cover 320–1440px, keyboard disclosure, sorting, filters, customer selection, status changes, dialogs, file search/list view and staff-state filtering. Two customer filter regression tests passed after sharing the mobile search control. Frontend TypeScript and whitespace checks passed. Reviewed screenshots for all seven main screens.
