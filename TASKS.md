# TASKS

## Done
- [x] Workspace files and synthetic fixtures (22 pieces, brand voice, research, gold examples)

## Next (needs Dorgham's approval where noted)
- [x] Stack approved by Dorgham: typed web app (TypeScript), SQLite for P0 behind a repository interface (Postgres later), single server-side data-access layer enforcing client scope, a test that fails if any query lacks a client filter. Not covered by this approval: per-client file layout, persistence rules, export pack format.
- [ ] Approve the two P0 exceptions: configurable text provider, allowlisted public fetch (limits in docs/specs).
- [ ] Record the spreadsheet baseline for one real week.
- [ ] Define "week" (Mon-Sun, Africa/Cairo), "ready for review", and the export pack format.
- [x] Write the failing P0 tests (A1, A3, A9, A12, A27, A31-A36). Done in 62b603f; A9 is covered only by the e2e skeleton `e2e/p0-walkthrough.spec.ts` (test.fixme until the web app exists), so A9's live test is still open.
- [ ] Mark the addendum superseded by v1.1; resolve audit items 11-15 (see prd-audit).
- [ ] `git init` and first commit (needs approval; local only).
