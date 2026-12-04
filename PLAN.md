# PLAN: STUDIO-PILOT-01 (P0), with v1.2 changes

## Decisions (Dorgham, 2026-12-04)
- Internal tool; two clients are the first test.
- Team is the core: a member (human or agent) holding a capability for a client enables the matching module.
- Clients approve by WhatsApp, email or call; record it in-app.
- Language: **English primary, Egyptian Arabic secondary** (cultural nuance matters; Arabic needs human review). Supersedes the "Egyptian first" reading in the v1.2 draft.
- AI provider is configured in Settings, never hardcoded (docs/specs/provider-settings-and-fetch.md).
- Repo is local, in this folder. Nothing is pushed.

## Steps
1. **Workspace and fixtures** (done): README, AGENTS, PLAN, TASKS, specs, synthetic fixtures.
2. **P0 spec and failing tests:** acceptance A1, A3, A9, A12 (Lodge), A27, A31, A32, plus new A33 capability gating, A34 client decision, A35 fetch safety, A36 voice/Arabic review. Pick the stack (recommended in TASKS.md) and get approval.
3. **Implementation handoff** to the executing tool (constrained prompt, stop conditions, evidence).

## P0 scope in one line
Team core (3 capabilities) -> research brief (fetch or operator citation) -> accepted insights -> provider-driven Lodge week draft -> scoped revisions -> immutable approval -> client decision -> export. Friends isolation check only.
