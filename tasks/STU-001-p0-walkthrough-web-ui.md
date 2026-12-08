---
id: STU-001
risk: medium
change_type: feature
depends_on: []
---
# STU-001 · Build the synthetic P0 walkthrough UI

**Status:** Draft for Dorgham's review. Do not start implementation until this task and the pilot policy are reviewed and merged.

## Outcome

An operator can walk through one synthetic Studio week in a browser, from reviewing research and drafting content to owner approval, recording the separate client decision, and exporting the approved revision. The interface makes the sample data and every approval boundary clear.

## Scope

- Build the first browser UI over the existing P0 capabilities and fixtures. Use only synthetic Lodge and Friends Bar data.
- Keep client scope enforced by the server-side data layer. The browser must not select or override the authenticated actor's client permissions.
- Show research evidence and its provenance. Support the current draft, revise, review, owner approval, client decision record and local export flow.
- Label sample content as synthetic. Keep the client decision distinct from owner approval.
- Support desktop and handset layouts, keyboard navigation with visible focus, and the documented Arabic RTL flow alongside English.
- Implement the Playwright acceptance paths already sketched in `e2e/p0-walkthrough.spec.ts` for A9 and the P0 portion of A30: keyboard operation, visible focus, Arabic RTL, and mixed-language text isolation. PDF shaping is outside P0; leave its snapshot `test.fixme` until PDF export is separately specified and approved.

## Out of scope

- Real client data, social-platform publishing or scheduling, client messages, paid requests, account connections, deployment, permission changes, or external provider calls.
- Changing approval authority, revision immutability, evidence states, client isolation, or export eligibility.
- Marking an item as sent. The UI may record a client decision only; it must not send content to a client or platform.
- Redesigning the product requirements in `docs/Project/`.

## Acceptance criteria

1. At desktop (1440×900) and handset (390×844), an operator can select the synthetic Lodge week dated 4–10 January 2027, inspect cited research, accept/reject/hold evidence, draft and revise content, and continue through the existing P0 workflow.
2. Owner approval and Arabic review apply to the exact current revision. Editing after approval creates a new revision and keeps it out of export until that revision is approved.
3. Recording a client decision is a separate local record. No action in the UI sends a post, message, payment, or external request.
4. Export contains exactly the eligible approved synthetic item, lists blocked and unapproved items as skipped, and produces the same `packHash` when inputs are unchanged.
5. Friends Bar cannot see Lodge content in rendered UI, API responses, or export. Anonymous access is denied. Synthetic fixtures are visibly labelled.
6. The walkthrough is operable by keyboard with visible focus. Arabic renders RTL with mixed-language text isolated; dates and export match the UI.
7. The A9 walkthrough and P0 A30 keyboard, focus, and RTL cases become executable and pass without weakening assertions. The rendered PDF Arabic-shaping snapshot remains `test.fixme` because P0 supports only local HTML export.

## Verification

- `pnpm typecheck`
- `pnpm test`
- Playwright acceptance on desktop and handset for A9 and the P0 accessibility portion of A30, including the Friends Bar isolation checks. Do not add or enable PDF export for this task.
- Review the export artifact and repeat-export hash using only synthetic fixtures.

## Dependencies and decisions

- This work depends on the owner reviewing this task and the report-only pilot policy.
- The current test file requests adding `@playwright/test`; confirm the dependency and browser installation before implementation.
- The current P0 spec supports local HTML export only. PDF export and its Arabic-shaping snapshot require a separate owner-approved product decision and task.
- Any needed deployment or preview target requires separate exact owner approval.
