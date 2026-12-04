# Spec: configurable AI provider and public fetch (P0)

## 1. Provider settings (no hardcoded Claude Code / Codex)
Settings > AI Providers lets the operator add, test, pause and remove providers. A provider is registered as an **agent member** of Team with an accountable human and per-client capabilities (`research.read`, `content.draft`, later `media.generate`). Registering a provider is what activates the Content section for that client.

Adapter kinds (the only kinds P0 supports):
| Kind | Config | Notes |
|---|---|---|
| `cli` | executable (picked by absolute path), argv template as an array, model flag, timeout, max output bytes | Prompt on stdin, structured JSON on stdout. **No shell string.** Empty environment plus an explicit allowlist. Uses the CLI's own sign-in, so no secret is stored. |
| `http-openai-compatible` | base URL, model, secret *reference name* | Key lives in the OS keychain or an env var outside the repo and app data. |
| `fixture` | none | Deterministic; always available for tests and offline use. |

Rules:
- Configuring a `cli` provider is **code execution on the host**. Settings writes are operator-only, show the exact command and require an explicit confirm. Never accept the command from model output, a fixture or imported data.
- "Test provider" runs a synthetic prompt and validates the output against the schema. A provider that fails the test cannot be enabled.
- Data sent: only the selected client's accepted insights, brand voice, selected fields and sanitized fixtures. Log redacted metadata (provider, client, field IDs, duration, outcome), never bodies or secrets.
- Output is an untrusted proposal: schema-valid, target IDs and revision must match, only requested fields change, a human accepts each change. A provider cannot approve, set `Arabic reviewed`, change capabilities or change settings.
- Pausing a provider disables the capability immediately; a running job stops at its next checkpoint.
- Switching provider must not change any review rule (contract is provider-independent).

## 2. Public fetch
GET-only adapter. Per-client domain allowlist in Settings. No login, no paywall or access-control bypass, honour robots.txt, rate-limited, size-limited, snapshot cached (URL, fetch time, content hash, excerpt, published date if present). Evidence state starts `unverified`. Non-allowlisted domains, redirects off the allowlist, and pages that require login are refused with a visible reason. Fallback is an operator-entered citation marked `operator-provided`.

### Allowlist starting points (examples, **verify each domain, its terms and robots.txt before adding**)
- **Official / seasonal:** egypt.travel (national tourism site), sis.gov.eg (State Information Service), the Red Sea Governorate's official site, the marina operator's own website, a holiday reference such as timeanddate.com for Egypt public holidays.
- **Platform and market guidance:** Meta's business and Instagram creator/business help pages, plus a small set of marketing-industry blogs (for example Sprout Social, Hootsuite, HubSpot).
- **Competitors:** only the public **websites** of 3 to 5 venues Dorgham names. Competitor Instagram or Facebook pages normally need login and restrict automated access, so use operator-entered citations for those rather than fetching.
- **Local events:** the venues' own event pages, never social platforms.
