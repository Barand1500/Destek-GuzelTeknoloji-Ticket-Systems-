# Customer mobile layout implementation plan

**Goal:** Make the existing customer portal usable on phones without horizontal scrolling through primary list information.

**Design:** The user chose compact rows with details revealed on tap. Keep the current React components, theme, fields and desktop tables. On phones, show order name, amount, status and permitted actions immediately; reveal date, number and credit count with an accessible toggle. Use the same pattern for subscriptions. Present tickets as compact rows linking to their full conversation. Keep agreements expandable. Reduce header, navigation, filter and empty-state height. Preserve payment, cancellation and permission behavior.

**Approaches:** Full vertical cards show every field but make lists excessively tall. Horizontally scrolling tables retain desktop density but hide payment status and actions. Compact rows with expandable details are the selected approach.

**Tech stack:** Existing React, CSS, Lucide icons and Playwright; no new dependencies.

- [x] Add a customer-only layout scope and responsive stylesheet. Compact the header and billing navigation without removing navigation access.
- [x] Adapt order and subscription rows using their existing data and action handlers. Add keyboard-accessible details toggles.
- [x] Adapt ticket rows, filters, agreements, top-up summary and credit history for phone widths. Keep desktop layouts intact.
- [x] Add meaningful populated and empty mobile fixtures. Verify visible primary information, detail expansion, navigation, cancellation confirmation and viewport fit at 320, 390 and 768 pixels in both themes. Check desktop at 1440 pixels.
- [x] Run focused Playwright tests, TypeScript and diff checks. Inspect screenshots.

**Validation:** Both theme/viewport matrix tests, compact empty-inbox test and existing unpaid-order cancellation test passed. The company credit-history test initially found an 11px overflow caused by a non-wrapping column heading; after correcting that mobile heading, its focused rerun passed. Frontend TypeScript and whitespace checks passed. Screenshots reviewed for orders, agreements, subscriptions, credit purchase, ticket lists, empty inbox and company credit history.
