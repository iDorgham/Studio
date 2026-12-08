import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { initPilotStore, startPilot, type PilotServer } from "../pilot/a9/app";
import { cookieOf, signIn } from "./pilot-session";

// STU-001 pilot server behaviour (docs/specs/p0-spec.md section 4a). Synthetic fixtures only, 127.0.0.1 only.
const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const WEEK = "2027-01-04";
const dir = mkdtempSync(join(tmpdir(), "studio-stu001-"));
const dbPath = join(dir, "pilot.db");
let owner: PilotServer;
let friends: PilotServer;
let approvalId = "";

beforeAll(async () => {
  initPilotStore(dbPath, repoRoot);
  owner = await signIn(await startPilot({ dbPath, repoRoot, persona: "owner", port: 0 }));
});
afterAll(async () => {
  await owner?.close();
  await friends?.close();
  rmSync(dir, { recursive: true, force: true });
});

async function call(method: string, path: string, body?: unknown, cookie = cookieOf(owner.url)): Promise<{ status: number; json: any }> {
  const res = await fetch(owner.url + path, {
    method,
    headers: { cookie, ...(body === undefined ? {} : { origin: owner.url, "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}
const week = () => call("GET", `/api/week?client=lodge&week=${WEEK}`);
const ldg03 = async () => (await week()).json.pieces.find((p: any) => p.id === "LDG-03");

describe("STU-001: anonymous access is denied", () => {
  it("the page and every read refuse a request without this run's cookie, and reveal no client data", async () => {
    for (const path of ["/", "/api/session", `/api/week?client=lodge&week=${WEEK}`, `/api/export?client=lodge&week=${WEEK}`]) {
      const res = await fetch(owner.url + path);
      expect([path, res.status]).toEqual([path, 401]);
      expect(await res.text()).not.toMatch(/Lodge|lodge|LDG-|Friends/);
    }
  });

  it("a wrong access value or a made-up cookie is refused", async () => {
    const wrong = await fetch(`${owner.url}/api/session`, {
      method: "POST",
      headers: { origin: owner.url, "content-type": "application/json" },
      body: JSON.stringify({ token: "0".repeat(64) }),
    });
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get("set-cookie")).toBeNull();
    const name = cookieOf(owner.url).split("=")[0];
    expect((await call("GET", "/api/session", undefined, `${name}=${"0".repeat(64)}`)).status).toBe(401);
  });

  it("an anonymous same-origin write is refused and records nothing", async () => {
    const res = await call("POST", "/api/finding/decide", { client: "lodge", findingId: "R-01", decision: "accepted" }, "");
    expect(res.status).toBe(401);
    expect((await week()).json.findings.find((f: any) => f.id === "R-01").decision).toBe("undecided");
  });

  it("the fragment-only entry link exchanges its token for an HttpOnly cookie without sending it in a URL", async () => {
    const entry = new URL(owner.entryUrl);
    expect(entry.pathname).toBe("/access");
    expect(entry.search).toBe("");
    expect(entry.hash).toMatch(/^#[a-f0-9]{64}$/);
    const landing = await fetch(`${owner.url}/access`);
    expect(landing.status).toBe(200);
    expect(await landing.text()).not.toContain(entry.hash.slice(1));
    const res = await fetch(`${owner.url}/api/session`, {
      method: "POST",
      headers: { origin: owner.url, "content-type": "application/json" },
      body: JSON.stringify({ token: entry.hash.slice(1) }),
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly/);
    expect(res.headers.get("set-cookie")).toMatch(/SameSite=Strict/);
  });

  it("the owner run's cookie does not open the Friends run", async () => {
    friends = await startPilot({ dbPath, repoRoot, persona: "friends", port: 0 });
    const value = cookieOf(owner.url).split("=")[1];
    const res = await fetch(`${friends.url}/api/session`, { headers: { cookie: `studio_pilot_${new URL(friends.url).port}=${value}` } });
    expect(res.status).toBe(401);
  });
});

describe("STU-001: client decision and export", () => {
  it("changes_requested without a field to reopen is refused and the approval stays", async () => {
    await call("POST", "/api/arabic/review", { client: "lodge", revisionId: (await ldg03()).revision.id });
    const approval = await call("POST", "/api/approval", { client: "lodge", pieceId: "LDG-03", revisionId: (await ldg03()).revision.id });
    expect(approval.status).toBe(200);
    approvalId = approval.json.id;
    const res = await call("POST", "/api/decision", { client: "lodge", approvalId, outcome: "changes_requested", note: "Synthetic", fieldsRequested: [] });
    expect(res.status).toBe(422);
    const piece = await ldg03();
    expect(piece.status).toBe("approved");
    expect(piece.decisions).toEqual([]);
  });

  it("a recorded decision is returned with its piece after the store is reopened", async () => {
    const res = await call("POST", "/api/decision", { client: "lodge", approvalId, outcome: "approved", note: "Synthetic client OK" });
    expect(res.status).toBe(200);
    await owner.close();
    owner = await signIn(await startPilot({ dbPath, repoRoot, persona: "owner", port: 0 }));
    expect((await ldg03()).decisions).toEqual([
      expect.objectContaining({ id: res.json.id, approvalId, channel: "whatsapp", outcome: "approved", note: "Synthetic client OK" }),
    ]);
  });

  it("the HTML export is visibly labelled synthetic, hashed as served, and repeats identically", async () => {
    const first = await call("GET", `/api/export?client=lodge&week=${WEEK}`);
    const second = await call("GET", `/api/export?client=lodge&week=${WEEK}`);
    expect(first.json.indexHtml).toMatch(/<body>\n<p[^>]*><strong>SYNTHETIC SAMPLE<\/strong>/);
    expect(first.json.hashes.indexHtml).toBe(createHash("sha256").update(first.json.indexHtml).digest("hex"));
    expect(second.json.hashes).toEqual(first.json.hashes);
  });
});
