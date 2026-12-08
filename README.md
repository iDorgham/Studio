# Social Media Automation Studio

![Status](https://img.shields.io/badge/status-P0%20implemented-brightgreen)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-26-339933?logo=nodedotjs&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-workspaces-F69220?logo=pnpm&logoColor=white)
![Tests](https://img.shields.io/badge/tests-Vitest-6E9F18?logo=vitest&logoColor=white)
![Fixtures](https://img.shields.io/badge/fixtures-synthetic-lightgrey)
![Visibility](https://img.shields.io/badge/visibility-internal-red)

An internal studio for planning, drafting and approving weekly social media content for small hospitality clients. An AI-assisted team drafts; a human approves; the client decides; nothing goes out without an exact, recorded approval.

> **Status:** workspace, specs, synthetic fixtures and the P0 implementation are done. The suite runs in CI on pull requests. A local, loopback-only web UI over synthetic data (`pilot/a9`) walks through the P0 week, with Playwright acceptance (`pnpm e2e`). It is not deployed, and it makes no real Claude CLI call.

---

## Contents

- [Why this exists](#why-this-exists)
- [P0 workflow](#p0-workflow)
- [Guardrails](#guardrails)
- [Pilot scope](#pilot-scope)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
- [Testing and acceptance](#testing-and-acceptance)
- [Documentation](#documentation)
- [Roadmap](#roadmap)
- [Working on this repo](#working-on-this-repo)
- [License](#license)

---

## Why this exists

The studio serves Dorgham's own clients: The Lodge Restaurant & Bar, Friends Bar and Hurghada Marina. These two clients are the first test, not the market. The first pilot runs one full week for **The Lodge** and uses **Friends Bar** only as an isolation check, to prove that one client's data never appears in another's views, API responses or exports.

Design principles:

- **Team is the core.** A member (human or agent) that holds a capability for a client enables the matching module.
- **Scope is enforced on the server.** Client scope comes from identity and membership, never from a client-supplied ID.
- **Humans decide.** Agents cannot approve their own output, set "Arabic reviewed", or grant themselves capabilities.
- **English first, Egyptian Arabic second.** Arabic output is a draft until a human reviews it.
- **Synthetic data only.** All fixtures are invented for testing and are not evidence of any real venue, dish or event.

---

## P0 workflow

The first build covers one complete loop for one client and one week (Monday to Sunday, `Africa/Cairo`):

| # | Step | What happens |
|---|------|--------------|
| 1 | **Select** | Pick a client and a week (The Lodge, 2027-01-04 to 2027-01-10). |
| 2 | **Research** | Review a cited research brief, from a fixture or an allowlisted public fetch, or a manual operator citation. |
| 3 | **Triage** | Accept, reject or hold each insight. Only accepted insights reach the drafter. |
| 4 | **Draft** | A configured text provider drafts the week, or an operator edits manually. |
| 5 | **Revise** | Leave scoped comments and make edits. Each save creates a new, immutable revision. |
| 6 | **Approve** | A human approves one exact revision of a piece. Edits after approval invalidate that approval only. |
| 7 | **Record decision** | Record the client's decision (WhatsApp, email or call) in the app. |
| 8 | **Export** | Produce a deterministic export pack containing approved revisions only. |

Each stage is gated by capability and client scope. If no member holds the capability for a client, the module shows an empty state (for example, "Add a content agent to enable drafting"), and manual editing still works.

---

## Guardrails

These rules are fixed by the spec and enforced by tests:

- **No external effects.** Nothing publishes, spends money, sends messages to clients, connects accounts, deploys or deletes without separate, exact approval from Dorgham.
- **Immutable approvals.** Approved revisions never change. An edit creates a new revision and invalidates approval for that revision only.
- **Evidence is never upgraded.** Evidence states (`verified`, `operator-provided`, `conflicting`, `stale`, `unverified-unavailable`) cannot be raised by operator approval.
- **Hierarchy is display data.** Reporting lines never grant permissions.
- **Out-of-scope means invisible.** A missing ID and an ID from another client return the same error, so the other client's existence is not revealed.
- **Secrets stay out of the repo.** Provider credentials are referenced by name and stored outside the repository.
- **Restricted fetch.** Public fetching is HTTPS-only, GET-only, allowlisted by exact host, honours `robots.txt`, refuses login pages and enforces a size cap.
- **Restricted provider calls.** The Claude CLI adapter runs with an absolute executable path, `shell: false`, a minimal environment, timeouts and an output cap. Untrusted fetched text is delimited and model output is validated before it is applied.

---

## Pilot scope

| In scope (P0) | Out of scope (P0) |
|---|---|
| One operator, two isolated client scopes | Publishing and scheduling to social platforms |
| One Lodge week (2027-01-04 to 2027-01-10) | Paid media, spend and ad accounts |
| Research brief, insight triage, drafting, revisions | Calendar and timeline views, channel previews |
| Immutable approvals and recorded client decisions | Media generation (slot exists, disabled) |
| Export pack (English and Arabic, RTL-aware HTML) | Hierarchy drag-and-drop, role library, managers (P3) |
| Friends Bar isolation check | Postgres, deployment |

Three capabilities exist in P0, and only these: `research.read`, `content.draft`, `media.generate`.

---

## Repository layout

```text
.
├── packages/
│   ├── core/        Domain contracts, errors, studio commands, export and hashing
│   ├── adapters/    Claude CLI provider adapter and related contracts
│   └── testing/     Test harness: seeded studio, fake text provider, fake fetch
├── tests/           Executable acceptance tests (vitest), one file per acceptance area
├── e2e/             Playwright walkthrough of the local pilot (pnpm e2e)
├── fixtures/        Synthetic workbook, brand voice, research and gold examples
│   ├── lodge/
│   └── friends/
├── docs/
│   ├── Project/     PRD v1.0 and v1.1 (EN and AR), owner-controlled
│   ├── specs/       P0 spec, team capabilities, provider settings, adapter contract
│   ├── review/      PRD audit and v1.2 change list
│   └── handoffs/    Implementation handoff for the coding agent
├── AGENTS.md        Rules for any coding agent working in this repo
├── PLAN.md          Decisions and P0 scope
├── TASKS.md         Next actions and approvals needed
└── vitest.config.ts, tsconfig.json, pnpm-workspace.yaml
```

Path aliases are defined in both `tsconfig.json` and `vitest.config.ts`:

- `@studio/core` → `packages/core/src/index.ts`
- `@studio/adapters` → `packages/adapters/src/index.ts`
- `@studio/testing` → `packages/testing/src/index.ts`

---

## Getting started

### Prerequisites

- **Node.js 26**, matching the `@types/node` version in `package.json`
- **pnpm**, since the workspace uses `pnpm-workspace.yaml` and `pnpm-lock.yaml`

### Install

```powershell
pnpm install
```

### Run the tests

```powershell
pnpm test
```

Watch mode while developing:

```powershell
pnpm test:watch
```

### Type-check

```powershell
pnpm typecheck
```

> **Expected state:** the suite is green on `main`. P0 is implemented and the acceptance tests pass. A failing run is a regression. Do not weaken a test to make it pass.

---

## Testing and acceptance

The P0 spec ([`docs/specs/p0-spec.md`](docs/specs/p0-spec.md)) maps each acceptance ID to a test file.

| Acceptance | Area | Test file |
|---|---|---|
| A1 | Client isolation, including the read-only "All clients" view | `tests/a1-isolation.test.ts` |
| A3 | Revisions are immutable, export and stale-approval handling | `tests/a3-revisions-export.test.ts` |
| A12 | Scoped comments and edits on the Lodge week | `tests/a12-scoped-edits.test.ts` |
| A27 | Approval is human-only, with no external effects | `tests/a27-approval.test.ts` |
| A31 | Research evidence states, claim gate, accepted-only drafting | `tests/a31-research.test.ts` |
| A32–A36 | Language, team capabilities, client decision, public fetch, Arabic review | `tests/a32-a36-language-team-client.test.ts`, `tests/a35-public-fetch.test.ts` |
| A9, A30 | Owner walkthrough and accessibility (desktop and handset) | `e2e/p0-walkthrough.spec.ts` (`pnpm e2e`; PDF shaping stays `test.fixme`) |
| Provider | Claude adapter contract (fake `spawn` only) | `tests/claude-adapter-contract.test.ts` |

The Playwright suite covers the local pilot at desktop and handset sizes. PDF export and its Arabic-shaping snapshot are not built (`test.fixme`), and the real Claude CLI call is out of scope: the pilot drafts with a fake text provider and the adapter is tested against a fake `spawn`.

---

## Documentation

| Document | Purpose |
|---|---|
| [PRD v1.1](docs/Project/Social-Media-Automation-Studio-PRD-v1.1.md) | Canonical product requirements (EN; [AR](docs/Project/Social-Media-Automation-Studio-PRD-v1.1.ar.md)) |
| [P0 spec](docs/specs/p0-spec.md) | Executable spec for the first build, with decisions and acceptance map |
| [Team capabilities](docs/specs/team-capabilities.md) | Members, the three capabilities and the availability rule |
| [Provider settings and fetch](docs/specs/provider-settings-and-fetch.md) | Configurable AI provider and allowlisted public fetch |
| [Claude adapter contract](docs/specs/claude-adapter-contract.md) | Constraints on invoking the Claude CLI |
| [Architecture review](docs/specs/architecture-review.md) | Architecture review notes |
| [PLAN.md](PLAN.md) | Decisions and the P0 scope in one line |
| [TASKS.md](TASKS.md) | Open approvals and next actions |
| [Step 3 handoff](docs/handoffs/step-3-implementation.md) | Current implementation brief, done criteria and stop conditions |

---

## Roadmap

- [x] Workspace, PRD, specs and synthetic fixtures
- [x] P0 spec and failing acceptance tests
- [x] Implementation handoff for Step 3
- [x] Stack approved (TypeScript web app, SQLite behind a repository interface, one server-side data-access layer that enforces client scope). Store layout, persistence rules and export format are still open.
- [ ] Approve the two P0 exceptions: configurable text provider and allowlisted public fetch
- [x] Implement P0 until `pnpm test` is fully green (merged in PR #2)
- [x] Local synthetic web UI for the P0 walkthrough, with Playwright acceptance
- [ ] Record the spreadsheet baseline for one real week
- [ ] Post-P0 phases (see PRD v1.1)

---

## Working on this repo

Read [`AGENTS.md`](AGENTS.md) before changing anything. The short version:

- **Spec first, then tests.** Work red, then green, then refactor, and show the failing-then-passing evidence.
- **Do not weaken tests.** If a test looks wrong, stop and raise it.
- **One implementer at a time** on overlapping files.
- **Do not edit `docs/Project/`.** It is owner-controlled.
- **Nothing is pushed, merged or deleted** without separate, exact approval from Dorgham.

---

## License

No license has been chosen. This is an internal project.
