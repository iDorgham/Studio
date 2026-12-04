import { spawn, type SpawnOptions } from "node:child_process";
import { ValidationError, type TextProvider } from "@studio/core";
import { createClaudeProvider, validateClaudeConfig, type FakeChild, type SpawnLike } from "./claude";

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
