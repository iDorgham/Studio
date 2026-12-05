# P0 spec: STUDIO-PILOT-01 (executable by tests/)

Status: draft for Dorgham's review. Source: PRD v1.1 + docs/review/prd-v1.2-change-list.md + decisions in PLAN.md. Tests in `tests/` are the executable form of this spec. The synthetic P0 pilot is implemented for review. The acceptance map in section 3 links each area to its executable tests.

## 1. Scope
One operator (Dorgham), two isolated client scopes (lodge, friends). Production of one Lodge week (2027-01-04 to 2027-01-10, Monday to Sunday, Africa/Cairo). Friends is an isolation check only. No publishing, spend, credentials, deployment, calendar/timeline, channel previews or simulated receipts.

Flow: select client+week -> research brief (fixture or allowlisted fetch, operator citation fallback) -> accept/reject/hold insights -> draft (agent) or edit (manual) -> scoped comments -> immutable approval -> client decision (WhatsApp/email/call, recorded) -> export pack.

## 2. Rules the tests fix (decisions made while specifying; change them here and in the test together)
- **Errors:** out-of-scope id and missing id both raise `NotFoundError` with identical messages. A non-member opening a client gets the same error as an unknown client.
- **Revisions:** append-only and frozen. Saving identical content returns the same revision (no-op). A stale `baseRevisionId` raises `ConflictError`.
- **Approval:** human only (agents get `ForbiddenError`). Allowed only on the latest revision of a non-blocked piece. A revision with non-empty Arabic text also needs a human Arabic review of that exact revision first (`ConflictError` otherwise, with no approval, status change or external effect). English-only revisions take the normal path. An edit after approval creates a new revision; the old approval stays attached to the old revision. A piece whose latest revision is not the approved one is **not exported** (`skipped: not_approved`).
- **Export:** approved revisions only; `skipped` lists blocked and not-approved pieces; deterministic `packHash`; files include English and Arabic text exactly; Arabic marked `lang="ar" dir="rtl"`, English `lang="en"`, mixed inline text wrapped in `<bdi>`.
- **Evidence:** only `verified` and current findings support a claim. `stale` is computed from `reviewBy` and the clock. Operator decisions never change `evidenceState`. Only `accepted` insights reach the drafter; used insights are linked on the revision.
- **Capabilities (exactly three):** `research.read`, `content.draft`, `media.generate`. A module is enabled for a client iff an active member holds its capability for that client. Pausing the holder disables it immediately. Media may be enabled but `available:false` in P0.
- **Human scope and owner (PRD v1.1 §11, A1):** the explicit owner (seed role `owner`, persisted as an owner marker) has implicit membership in every client and passes capability checks there, but only for a module that is already enabled. This is actor authority only: it does not by itself enable a module, and a module stays enabled only while an active holder grant exists (rule above). Every other member, human staff or agent, is in a client only through a grant there, and holds a capability only through a grant there. Only the owner grants, pauses, resumes or registers agents, so a staff member cannot grant itself access. Unknown and out-of-scope clients both raise `NotFoundError` with the same message. A store with no owner marker gives nobody owner access (fails closed).
- **Drafting:** `draftWeek`, `applyComments` and `acceptProposal` require the calling actor to hold `content.draft` for that client, not only some other holder.
- **Client decision:** requires an existing approval; human only; `changes_requested` reopens only the named fields, other fields reject edits (`ValidationError`).
- **Arabic review (P0 reviewer = the owner only):** only the owner (Dorgham, the single P0 owner) sets `arabicReviewed`, and only on the current revision that has Arabic text. Staff in scope and agents are refused with `ForbiddenError`. A new revision that contains Arabic starts unreviewed, so approval needs a fresh owner review of that exact state; an English-only revision takes the normal path. Existing approvals and their records are never rewritten.
- **Stores without an owner marker (legacy):** they give nobody owner authority (fail closed). P0 has no runtime recovery or attribution API, and no code infers owner authority from names, relationships or other stored contents. Such a store is left unchanged; its historical records stay readable as data and are never rewritten.
- **Fetch:** https only, GET only, allowlist by exact host or subdomain (no look-alikes), no redirect off the allowlist, login pages refused, robots.txt honoured, size cap, cached within TTL; snapshot evidence starts `unverified-unavailable`.
  - **Robots decisions (approved by Dorgham, Option A):** the fetcher's product token is `StudioP0`, matched case-insensitively. A group naming it applies in preference to the `*` group. Multiple matching groups are merged by union, and a tie resolves to disallow.
  - **Existing robots behaviour, unchanged:** a robots.txt that is redirected (not followed), returns 5xx or 429, or is 3xx is an unavailable policy and fails closed. A 404 or other 4xx means no robots rules apply. A redirect destination's own robots.txt is read before its page is requested.
- **Provider (Claude CLI):** absolute `.exe` path only (no `.cmd/.bat/.ps1`, no shell strings), `shell:false`, flags per the spike, prompt on stdin, env allowlist of exactly `SystemRoot` and `USERPROFILE`, neutral empty working directory, timeout and output cap enforced, JSON envelope parsed, over-cap or error envelopes are failures. Untrusted fetched text is delimited and cannot close its own block. Model output is validated: only requested piece IDs and fields, no settings or capability changes.

## 3. Acceptance map
| ID | Where | Notes |
|---|---|---|
| A1 | tests/a1-isolation | includes All-clients read-only view |
| A3 (P0 part) | tests/a3-revisions-export | immutability, no-op save, conflict, export, stale approval |
| A9, A30 | e2e/p0-walkthrough.spec.ts | `test.fixme` until the web app exists |
| A12 (Lodge) | tests/a12-scoped-edits | five comments, three drafts, conflict surfaced |
| A27 (P0 part) | tests/a27-approval | no external effects; agent cannot approve |
| A31 | tests/a31-research | five evidence states, claim gate, stale-by-clock, accepted-only drafting |
| A32 | tests/a32-a36-language-team-client | data and export level; layout in e2e |
| A33 | same file | capability gating |
| A34 | same file | client decision |
| A35 | tests/a35-public-fetch | |
| A36 | tests/a32-a36-language-team-client | Arabic review |
| Adapter contract | tests/claude-adapter-contract | grounded in docs/specs/spike-claude-no-tools.md |

## 4. Known gaps and assumptions (flag, do not guess)
- Claude JSON envelope shape (`type`, `is_error`, `result`) is assumed from standard output; confirm against the spike report before implementing `parseClaudeJson`.
- Next.js UI is not specified here beyond e2e skeletons; the visual mockup is still missing.
- "Ready for review" is a status set by fixtures and `saveRevision`; the transition rules between `draft`, `in_review` and `changes_requested` need Dorgham's confirmation.
- Typecheck (`tsc`) is part of the evidence and runs in CI. e2e is excluded from `tsconfig.json` until Playwright is installed.
- Dependency versions are not pinned in `package.json`; `pnpm add -D` will pin them (vitest, typescript, @types/node, later zod, playwright).
