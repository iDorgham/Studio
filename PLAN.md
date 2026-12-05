# PLAN: STUDIO-PILOT-01 (P0), with v1.2 changes

## Decisions (Dorgham, 2026-12-04)
- Internal tool; two clients are the first test.
- Team is the core: a member (human or agent) holding a capability for a client enables the matching module.
- Clients approve by WhatsApp, email or call; record it in-app.
- Language: **English primary, Egyptian Arabic secondary** (cultural nuance matters; Arabic needs human review). Supersedes the "Egyptian first" reading in the v1.2 draft.
- AI provider is configured in Settings, never hardcoded (docs/specs/provider-settings-and-fetch.md).
- The synthetic P0 pilot is under review in Draft PR #15 in the private `iDorgham/Studio` repository. Review the full pilot, not just the write-protection fix. This draft is not approval to merge or deploy.

## Steps
1. **Workspace and fixtures** (done): README, AGENTS, PLAN, TASKS, specs, synthetic fixtures.
2. **P0 spec and failing tests:** acceptance A1, A3, A9, A12 (Lodge), A27, A31, A32, plus new A33 capability gating, A34 client decision, A35 fetch safety, A36 voice/Arabic review. Pick the stack (recommended in TASKS.md) and get approval.
3. **Implementation handoff** to the executing tool (constrained prompt, stop conditions, evidence).

## P0 scope in one line
Team core (3 capabilities) -> research brief (fetch or operator citation) -> accepted insights -> provider-driven Lodge week draft -> scoped revisions -> immutable approval -> client decision -> export. Friends isolation check only.

## P0 persistence (approved by Dorgham, 2026-12-05)
- **Store:** one SQLite file, opened with `node:sqlite` (built into the pinned Node 26.13.1, no install). One writer. Access is client-scoped: every per-client read and write carries the client ID as a bound parameter.
- **Explicit init only:** `initStudioStore(path)` creates a new file and refuses an existing path. Opening never creates a file.
- **Refusals leave the file untouched:** a missing store, a file that is not a valid store, or an incompatible schema version is refused with a `StoreError`. Nothing is reset or overwritten.
- **Persisted:** durable IDs (the counter), members and grants, client definitions, per-client pieces, immutable revisions, piece status and pointers, approvals, client decisions, research findings and their decisions, and Arabic review flags.
- **Not persisted:** proposals (preview only), the fetch cache, provider state.
- **Atomic commits:** each mutation commits in one transaction. If the commit fails, the in-memory change is rolled back and nothing is written.
- **Reproducibility bar:** the same build with the same inputs gives the same `packHash` and `manifest.json` SHA-256 after a restart. This is not a frozen export format; the format is still undefined (TASKS).
- **Not covered:** a production database, backup and restore, multiple writers, migrations beyond schema v1, and Postgres.
