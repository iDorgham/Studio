import { describe, it, expect } from "vitest";
import { EventEmitter } from "node:events";
import { createTestStudio } from "@studio/testing";
import { buildProviders } from "@studio/adapters";
import type { FakeChild } from "@studio/adapters";
import { ProviderOutputError } from "@studio/core";

// Offline wiring test: the Claude provider runs through the real studio path with an injected fake spawn.
// The real CLI is never started, and no network is used.
const config = {
  exePath: "C:/Users/User/.local/bin/claude.exe", model: "sonnet", timeoutMs: 30_000, maxOutputBytes: 65_536,
  envAllowlist: ["SystemRoot", "USERPROFILE"], workDir: "C:/Users/User/AppData/Local/Temp/studio-provider-empty",
};

function spawnReturning(resultText: string) {
  const calls: { cmd: string; args: string[]; opts: any; stdin: string[] }[] = [];
  const spawn = (cmd: string, args: string[], opts: any): FakeChild => {
    const rec = { cmd, args, opts, stdin: [] as string[] };
    calls.push(rec);
    const child = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(), stderr: new EventEmitter(), kill() {},
      stdin: {
        write(s: string) { rec.stdin.push(s); },
        end() {
          setImmediate(() => {
            child.stdout.emit("data", Buffer.from(JSON.stringify({ type: "result", subtype: "success", is_error: false, num_turns: 1, permission_denials: [], result: resultText })));
            child.emit("close", 0);
          });
        },
      },
    });
    return child as unknown as FakeChild;
  };
  return { spawn, calls };
}

function lodgeWithClaude(spawn: ReturnType<typeof spawnReturning>["spawn"]) {
  const providers = buildProviders({ claude: { adapterId: "claude-local", config, spawn } });
  const ctx = createTestStudio({ providers });
  const agent = ctx.studio.team.registerAgent(ctx.dorgham, { name: "claude", adapterId: "claude-local", accountableMemberId: ctx.dorgham });
  ctx.studio.team.grant(ctx.dorgham, agent, "content.draft", "lodge");
  return { ctx, s: ctx.studio.session(ctx.dorgham).forClient("lodge") };
}

describe("provider wiring: Claude provider through the studio", () => {
  it("draftWeek goes through the real provider path and creates a validated revision", async () => {
    const { spawn, calls } = spawnReturning(JSON.stringify({ proposals: [{ pieceId: "LDG-03", fields: { caption_en: "Synthetic wiring line." } }] }));
    const { s } = lodgeWithClaude(spawn);
    s.research.decide("R-01", "accepted");
    const revs = await s.content.draftWeek({ weekStart: "2027-01-04" });
    expect(revs.map((r) => r.pieceId)).toEqual(["LDG-03"]);
    expect(s.getRevision(revs[0]!.id).fields.caption_en).toBe("Synthetic wiring line.");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.opts.shell).toBe(false);
    expect(calls[0]!.args).toContain("--tools");
    expect(calls[0]!.stdin.join("")).toContain("<untrusted_data>");
    const expectedEnv = ["SystemRoot", "USERPROFILE"].filter((k) => process.env[k] !== undefined).sort();
    expect(Object.keys(calls[0]!.opts.env).sort()).toEqual(expectedEnv);
  });

  it("an out-of-scope proposal from the model is rejected and nothing is saved", async () => {
    const { spawn } = spawnReturning(JSON.stringify({ proposals: [{ pieceId: "FRD-03", fields: { caption_en: "x" } }] }));
    const { s } = lodgeWithClaude(spawn);
    s.research.decide("R-01", "accepted");
    const before = s.getPiece("LDG-03").latestRevisionId;
    await expect(s.content.draftWeek({ weekStart: "2027-01-04" })).rejects.toBeInstanceOf(ProviderOutputError);
    expect(s.getPiece("LDG-03").latestRevisionId).toBe(before);
  });

  it("applyComments through the real provider returns a preview only", async () => {
    const { spawn } = spawnReturning(JSON.stringify({ proposals: [{ pieceId: "LDG-03", fields: { caption_en: "Warmer." } }] }));
    const { s } = lodgeWithClaude(spawn);
    const before = s.getPiece("LDG-03").latestRevisionId;
    const set = await s.content.applyComments([{ pieceId: "LDG-03", field: "caption_en", instruction: "warmer" }]);
    expect(set.proposals[0]).toMatchObject({ pieceId: "LDG-03", field: "caption_en", after: "Warmer." });
    expect(s.getPiece("LDG-03").latestRevisionId).toBe(before);
  });

  it("a non-absolute exePath is refused before any spawn", () => {
    expect(() => buildProviders({ claude: { adapterId: "claude-local", config: { ...config, exePath: "claude" }, spawn: () => { throw new Error("spawned"); } } })).toThrow();
  });
});
