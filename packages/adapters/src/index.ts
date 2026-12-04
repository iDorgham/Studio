import type { Fields } from "@studio/core";
export interface ClaudeCliConfig { exePath: string; model: string; timeoutMs: number; maxOutputBytes: number; envAllowlist: string[]; workDir: string }
export interface Invocation { command: string; args: string[]; env: Record<string, string>; cwd: string; stdin: string; spawnOptions: { shell: false; windowsHide: true } }
export interface ProviderRequest { instructions: string; untrustedData: string[]; targets: { pieceId: string; fields: (keyof Fields)[] }[] }
export interface FakeChild { stdout: NodeJS.EventEmitter; stderr: NodeJS.EventEmitter; on(ev: string, cb: (...a: any[]) => void): void; kill(): void; stdin: { write(s: string): void; end(): void } }
const NI = () => { throw new Error("NOT_IMPLEMENTED"); };
export function buildClaudeInvocation(_cfg: ClaudeCliConfig, _req: ProviderRequest): Invocation { return NI() as never; }
export function validateClaudeConfig(_cfg: unknown): ClaudeCliConfig { return NI() as never; }
export function parseClaudeJson(_stdout: string, _maxBytes: number): string { return NI() as never; }
export function runClaude(_inv: Invocation, _opts: { spawn: (cmd: string, args: string[], o: unknown) => FakeChild; timeoutMs: number; maxOutputBytes: number }): Promise<string> { return NI() as never; }
export function validateProposal(_out: unknown, _req: ProviderRequest): { pieceId: string; fields: Partial<Fields> }[] { return NI() as never; }
export interface FetchTransport { (req: { method: string; url: string }): Promise<{ status: number; body: string; headers: Record<string, string> }> }
export interface Snapshot { url: string; fetchedAt: string; contentHash: string; excerpt: string; evidenceState: "unverified-unavailable" }
export function createPublicFetcher(_cfg: { allowlist: string[]; transport: FetchTransport; now: () => string; maxBytes: number; cacheTtlMs: number }): { fetchSnapshot(url: string): Promise<Snapshot> } { return NI() as never; }
