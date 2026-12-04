# Contract: Claude CLI text provider (`kind: "cli"`, preset `claude`)

Status: draft, 2026-12-04. Evidence: `spike-claude-no-tools.md` (Claude Code 2.1.332, Node 26.13.1, Windows 11). Executable form: `packages/adapters/test/claude-cli.contract.test.ts`.

Codex or any other CLI must satisfy the same `TextProvider` port. Only the preset (argv and output parsing) changes, never the review rules.

## 1. Port (owned by `@studio/core`)

```ts
interface TextProvider {
  readonly id: string;                 // registry ID, e.g. "claude-local"
  draft(req: DraftRequest, signal?: AbortSignal): Promise<DraftProposal>;
  healthCheck(): Promise<ProviderHealth>;
}

interface DraftRequest {
  requestId: string;                   // idempotency key: client + piece + base revision hash + fields
  clientId: string;
  pieceId: string;
  baseRevisionId: string;
  fields: ContentField[];              // the only fields the provider may return
  current: Partial<Record<ContentField, string>>;
  voice: BrandVoice;                   // includes arabicRegister: "Egyptian colloquial"
  goldExamples: { en: string; ar: string }[];
  insights: { id: string; finding: string; evidenceState: EvidenceState; caveat: string }[]; // accepted only
  fetchedExcerpts: { insightId: string; url: string; text: string }[];                       // untrusted
}

interface DraftProposal {
  requestId: string;
  pieceId: string;
  baseRevisionId: string;
  fields: Partial<Record<ContentField, string>>;  // keys must be a subset of request.fields
  notes?: string;
  provider: { id: string; durationMs: number; costUsd?: number };
}
```

## 2. Configuration (stored in the org database, edited only in Settings by a human owner)

```ts
interface ClaudeCliConfig {
  id: string;
  executable: string;      // absolute path, must end in .exe, must exist
  model: string;           // e.g. "sonnet"
  workDir: string;         // absolute; created empty by the adapter; must not be inside dataDir or the repo
  envAllowlist: string[];  // default ["SystemRoot", "USERPROFILE"]
  timeoutMs: number;       // default 120000, max 600000
  maxOutputBytes: number;  // default 65536
  systemPrompt?: string;   // default DATA_ONLY_SYSTEM_PROMPT
}
```

**Validation:** `validateClaudeConfig` rejects all of the following with `ConfigError`:
- a relative path
- `.cmd`, `.bat`, `.ps1` or `.js` targets
- a missing file
- `envAllowlist` entries matching `/^(ANTHROPIC_|CLAUDE_CODE_|OPENAI_|.*_TOKEN$|.*_KEY$|.*PROXY.*)/i`
- a `workDir` inside `dataDir` or the repo
- `timeoutMs` or `maxOutputBytes` out of range

## 3. Invocation (exact)

```ts
spawn(config.executable, [
  "-p", "--output-format", "json",
  "--tools", "",
  "--strict-mcp-config",
  "--setting-sources", "",
  "--safe-mode",
  "--disable-slash-commands",
  "--permission-mode", "dontAsk",
  "--permission-prompts", "none",
  "--no-session-persistence",
  "--model", config.model,
  "--system-prompt", systemPrompt,
], {
  cwd: config.workDir,
  env: pick(process.env, config.envAllowlist),   // nothing else
  shell: false,
  windowsHide: true,
  stdio: ["pipe", "pipe", "pipe"],
});
// prompt is written to stdin, then stdin is closed; the prompt never appears in argv
```

The adapter depends on an injected `spawn` function, so the contract tests run without the real CLI.

## 4. Prompt assembly

`buildPrompt(req)` returns one string, in this order:

1. The task: client display name, piece ID, the requested fields, and the instruction to reply with JSON only, matching `{"fields": {...}, "notes": "..."}`.
2. The brand voice, with the Arabic register (Egyptian colloquial) and the gold examples.
3. Accepted insights: ID, finding, evidence state and caveat. A finding whose state cannot substantiate a claim is labelled "not a fact; do not state as fact".
4. Fetched excerpts, each wrapped as `<fetched_data source="URL">…</fetched_data>`. Any `<` or `>` inside the excerpt is escaped, so the data cannot close the tag.
5. The current values of the requested fields only.

The prompt never contains: another client's data, rejected or held findings, secrets, file paths of the repo or `dataDir`, or approval state.

## 5. Output handling

1. **Timeout:** when `timeoutMs` elapses, kill the process and raise `ProviderError("timeout")`.
2. **Output cap:** when stdout exceeds `maxOutputBytes`, kill the process and raise `ProviderError("output_cap")`. A partial JSON envelope is never parsed.
3. **Envelope:** parse stdout as the CLI's JSON envelope, then check it in this order:
   - not JSON → `bad_envelope`
   - non-zero exit → `nonzero_exit`
   - `is_error: true` or `subtype` other than `success` → `provider_error`
   - `permission_denials` not empty, or `num_turns` > 1 → `tool_use_detected`
4. **Result:** parse `result` as JSON (a single ```json fence is allowed and stripped) and validate it with Zod.
   - Unknown keys or non-string values → `schema_invalid`.
   - A key outside `request.fields` → `field_scope_violation`: the whole proposal is rejected, not trimmed.
5. **Proposal:** return `DraftProposal` with the request's `requestId`, `pieceId` and `baseRevisionId` (never taken from model output), plus `durationMs` and `total_cost_usd`.

## 6. Health check

`healthCheck()` runs a synthetic prompt with `--output-format stream-json --verbose` and reads the `system/init` event.
- It is `ok` only if `tools` and `mcp_servers` are both empty arrays, the exit code is 0, and the result validates.
- Otherwise it returns `{ ok: false, reason }`, and the provider cannot be enabled.
- It records the CLI version from `--version`. A major version above the tested one returns `ok: false` with reason `untested_version`.

## 7. Logging

Log only: provider ID, client ID, piece ID, requested field names, duration, outcome code and cost. Never log prompt bodies, outputs or environment values.

## 8. Non-goals

Streaming partial drafts, multi-turn sessions, `--json-schema` structured output (to evaluate later), and Arabic-quality scoring.
