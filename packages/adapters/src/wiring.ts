import { spawn, type SpawnOptions } from "node:child_process";
import { ValidationError, type SourceFetcher, type TextProvider } from "@studio/core";
import { createClaudeProvider, validateClaudeConfig, type FakeChild, type SpawnLike } from "./claude";
import { createNodeTransport, createPublicFetcher, type FetchTransport } from "./fetch";

/** Production spawn: the child is started with the options the Claude adapter builds (absolute exe, shell:false). */
export const nodeSpawn: SpawnLike = (command, args, options) =>
  spawn(command, args, options as SpawnOptions) as unknown as FakeChild;

/** Composition root for providers. Validates the Claude config before anything can spawn. */
export function buildProviders(opts: {
  claude?: { adapterId: string; config: unknown; spawn?: SpawnLike };
}): Record<string, TextProvider> {
  const providers: Record<string, TextProvider> = {};
  if (opts.claude) {
    if (!opts.claude.adapterId.trim()) throw new ValidationError(["adapterId"], "Provider adapterId must be non-empty");
    const config = validateClaudeConfig(opts.claude.config);
    providers[opts.claude.adapterId] = createClaudeProvider({ config, spawn: opts.claude.spawn ?? nodeSpawn });
  }
  return providers;
}

/** Composition root for public fetching. Allowlist entries must be bare hostnames (no scheme, path or port). */
export function buildFetcher(opts: { allowlist: string[]; maxBytes: number; cacheTtlMs: number; now: () => string; transport?: FetchTransport }): SourceFetcher {
  const allowlist = opts.allowlist.map((h) => h.toLowerCase());
  const bad = allowlist.filter((h) => !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(h));
  if (allowlist.length === 0 || bad.length) throw new ValidationError(bad.length ? bad : ["allowlist"], "Allowlist entries must be bare hostnames");
  if (!Number.isInteger(opts.maxBytes) || opts.maxBytes < 1) throw new ValidationError(["maxBytes"]);
  if (!Number.isInteger(opts.cacheTtlMs) || opts.cacheTtlMs < 0) throw new ValidationError(["cacheTtlMs"]);
  return createPublicFetcher({ allowlist, transport: opts.transport ?? createNodeTransport({ maxBytes: opts.maxBytes }), now: opts.now, maxBytes: opts.maxBytes, cacheTtlMs: opts.cacheTtlMs });
}
