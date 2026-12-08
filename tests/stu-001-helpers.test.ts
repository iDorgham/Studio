import { describe, it, expect, vi, afterEach } from "vitest";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { initPilotStore } from "../pilot/a9/app";
import { openInDefaultBrowser } from "../pilot/a9/main";
import { startPilot } from "./pilot-session";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

afterEach(() => vi.unstubAllGlobals());

describe("STU-001: a failed test sign-in leaves no server behind", () => {
  it("closes the launched pilot before rethrowing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "studio-stu001-signin-"));
    const dbPath = join(dir, "pilot.db");
    initPilotStore(dbPath, repoRoot);
    let sessionUrl = "";
    vi.stubGlobal("fetch", async (url: string) => { sessionUrl = url; return new Response(null, { status: 500 }); });
    await expect(startPilot({ dbPath, repoRoot, persona: "owner", port: 0 })).rejects.toThrow("sign-in failed with status 500");
    vi.unstubAllGlobals();
    await expect(fetch(sessionUrl)).rejects.toThrow();
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("STU-001: the URL handler's failure is reported without the token", () => {
  const url = `http://127.0.0.1:1/access#${"a".repeat(64)}`;
  const run = (code: number | null) => {
    const child = Object.assign(new EventEmitter(), { unref: () => undefined });
    const messages: string[] = [];
    openInDefaultBrowser(url, () => child, (m) => messages.push(m));
    child.emit("exit", code);
    return messages;
  };

  it("says what to do when the handler exits with an error or is killed", () => {
    for (const code of [1, null]) {
      const messages = run(code);
      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatch(/default browser.*restart/);
      expect(messages[0]).not.toContain("a".repeat(64));
    }
  });

  it("says nothing when the handler succeeds", () => {
    expect(run(0)).toEqual([]);
  });
});
