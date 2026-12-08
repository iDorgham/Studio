import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { request as httpRequest } from "node:http";
import { initPilotStore, type PilotServer } from "../pilot/a9/app";
import { cookieOf, startPilot } from "./pilot-session";

// A9 local pilot, driven over real HTTP on 127.0.0.1 (ephemeral port). Synthetic fixtures only. This file is the local server
// and domain check. It is NOT the browser walkthrough: that is recorded separately and is needed before A9 counts as done.
const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const WEEK = "2027-01-04";
const dir = mkdtempSync(join(tmpdir(), "studio-a9-"));
const dbPath = join(dir, "pilot.db");
const shared: Record<string, any> = {};
let owner: PilotServer;
let friends: PilotServer;

afterAll(async () => {
  await owner?.close().catch(() => undefined);
  await friends?.close().catch(() => undefined);
  rmSync(dir, { recursive: true, force: true });
});

async function call(base: string, method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(base + path, {
    method,
    // A same-origin JSON write, as the browser UI sends it: the exact server origin and application/json.
    headers: { cookie: cookieOf(base), ...(body === undefined ? {} : { origin: base, "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}

describe("A9 pilot: owner walkthrough over the local UI API", () => {
  beforeAll(() => {
    initPilotStore(dbPath, repoRoot);
  });

  it("serves only on 127.0.0.1 and labels itself synthetic", async () => {
    owner = await startPilot({ dbPath, repoRoot, persona: "owner", port: 0 });
    expect(owner.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const s = await call(owner.url, "GET", "/api/session");
    expect(s.status).toBe(200);
    expect(s.json.synthetic).toBe(true);
    expect(s.json.writable).toBe(true);
    expect(s.json.clients.map((c: any) => c.id)).toEqual(["lodge", "friends"]);
  });

  it("the Lodge week lists LDG-02 and LDG-04 (blocked) and LDG-03 (draft), with five cited findings; R-03 is stale by date", async () => {
    const w = await call(owner.url, "GET", `/api/week?client=lodge&week=${WEEK}`);
    expect(w.status).toBe(200);
    expect(w.json.pieces.map((p: any) => [p.id, p.status])).toEqual([["LDG-02", "blocked"], ["LDG-03", "draft"], ["LDG-04", "blocked"]]);
    expect(w.json.findings).toHaveLength(5);
    const byId = Object.fromEntries(w.json.findings.map((f: any) => [f.id, f]));
    expect(byId["R-01"].evidenceState).toBe("verified");
    expect(byId["R-03"].evidenceState).toBe("stale");
    for (const f of w.json.findings) {
      expect(f.source.title && f.source.publisher && f.source.locator).toBeTruthy();
      expect(f.caveat).toBeTruthy();
    }
    shared.firstRevisionId = w.json.pieces.find((p: any) => p.id === "LDG-03").revision.id;
  });

  it("operator decisions accept, hold and reject findings and never change evidence state", async () => {
    const a = await call(owner.url, "POST", "/api/finding/decide", { client: "lodge", findingId: "R-01", decision: "accepted" });
    const h = await call(owner.url, "POST", "/api/finding/decide", { client: "lodge", findingId: "R-04", decision: "held" });
    const r = await call(owner.url, "POST", "/api/finding/decide", { client: "lodge", findingId: "R-05", decision: "rejected" });
    expect([a.status, h.status, r.status]).toEqual([200, 200, 200]);
    const w = await call(owner.url, "GET", `/api/week?client=lodge&week=${WEEK}`);
    const byId = Object.fromEntries(w.json.findings.map((f: any) => [f.id, f]));
    expect(byId["R-01"].decision).toBe("accepted");
    expect(byId["R-04"].decision).toBe("held");
    expect(byId["R-04"].evidenceState).toBe("conflicting");
    expect(byId["R-05"].decision).toBe("rejected");
    expect(byId["R-01"].evidenceState).toBe("verified");
  });

  it("draft via the fake provider feeds only accepted findings into the draft revision", async () => {
    const d = await call(owner.url, "POST", "/api/draft", { client: "lodge", week: WEEK });
    expect(d.status).toBe(200);
    expect(d.json.created).toHaveLength(1);
    expect(d.json.created[0].pieceId).toBe("LDG-03");
    expect(d.json.created[0].insightIds).toEqual(["R-01"]);
    expect(d.json.created[0].fields.caption_en).toMatch(/^SYNTHETIC draft for LDG-03/);
    shared.draftRevisionId = d.json.created[0].id;
  });

  it("a save against a stale base revision is refused with a conflict", async () => {
    const res = await call(owner.url, "POST", "/api/revision/save", {
      client: "lodge", pieceId: "LDG-03", baseRevisionId: shared.firstRevisionId, caption_en: "Stale attempt.",
    });
    expect(res.status).toBe(409);
  });

  it("a scoped revision saves exact fields, and an unchanged repeat save is a no-op", async () => {
    const save = await call(owner.url, "POST", "/api/revision/save", {
      client: "lodge", pieceId: "LDG-03", baseRevisionId: shared.draftRevisionId,
      caption_en: "Synthetic reviewed line, warmer.", caption_ar: "(تجريبي) نص مراجعة للمحتوى.",
    });
    expect(save.status).toBe(200);
    expect(save.json.fields.caption_en).toBe("Synthetic reviewed line, warmer.");
    shared.reviewedRevisionId = save.json.id;
    const again = await call(owner.url, "POST", "/api/revision/save", {
      client: "lodge", pieceId: "LDG-03", baseRevisionId: shared.reviewedRevisionId,
      caption_en: "Synthetic reviewed line, warmer.", caption_ar: "(تجريبي) نص مراجعة للمحتوى.",
    });
    expect(again.status).toBe(200);
    expect(again.json.id).toBe(shared.reviewedRevisionId);
  });

  it("approval is exact: the superseded draft cannot be approved, the latest revision can", async () => {
    const old = await call(owner.url, "POST", "/api/approval", { client: "lodge", pieceId: "LDG-03", revisionId: shared.draftRevisionId });
    expect(old.status).toBe(409);
    // P0 order: the owner reviews the Arabic of this exact revision first; approval before review is refused (A32).
    const early = await call(owner.url, "POST", "/api/approval", { client: "lodge", pieceId: "LDG-03", revisionId: shared.reviewedRevisionId });
    expect(early.status).toBe(409);
    const reviewed = await call(owner.url, "POST", "/api/arabic/review", { client: "lodge", revisionId: shared.reviewedRevisionId });
    expect(reviewed.status).toBe(200);
    const ok = await call(owner.url, "POST", "/api/approval", { client: "lodge", pieceId: "LDG-03", revisionId: shared.reviewedRevisionId });
    expect(ok.status).toBe(200);
    expect(ok.json.revisionId).toBe(shared.reviewedRevisionId);
    shared.approvalId = ok.json.id;
  });

  it("the blocked piece cannot be approved", async () => {
    const w = await call(owner.url, "GET", `/api/week?client=lodge&week=${WEEK}`);
    const blocked = w.json.pieces.find((p: any) => p.id === "LDG-04");
    const res = await call(owner.url, "POST", "/api/approval", { client: "lodge", pieceId: "LDG-04", revisionId: blocked.revision.id });
    expect(res.status).toBe(409);
  });

  it("the Arabic review is recorded by the human operator on the latest revision", async () => {
    const res = await call(owner.url, "POST", "/api/arabic/review", { client: "lodge", revisionId: shared.reviewedRevisionId });
    expect(res.status).toBe(200);
    expect(res.json.arabicReviewed).toBe(true);
  });

  it("a WhatsApp client decision is recorded against the approval and nothing is sent", async () => {
    const res = await call(owner.url, "POST", "/api/decision", {
      client: "lodge", approvalId: shared.approvalId, outcome: "approved", note: "Synthetic client OK",
    });
    expect(res.status).toBe(200);
    expect(res.json.channel).toBe("whatsapp");
    shared.decisionId = res.json.id;
  });

  it("export contains only approved current content, with the decision, the blocked skip and RTL Arabic markup", async () => {
    const e = await call(owner.url, "GET", `/api/export?client=lodge&week=${WEEK}`);
    expect(e.status).toBe(200);
    const revs = e.json.manifest.revisions;
    expect(revs.map((r: any) => r.pieceId)).toEqual(["LDG-03"]);
    expect(revs[0].revisionId).toBe(shared.reviewedRevisionId);
    expect(revs[0].clientDecisionId).toBe(shared.decisionId);
    expect(e.json.manifest.skipped).toEqual([{ pieceId: "LDG-02", reason: "blocked" }, { pieceId: "LDG-04", reason: "blocked" }]);
    expect(e.json.indexHtml).toMatch(/lang="ar" dir="rtl"/);
    expect(e.json.hashes.packHash).toMatch(/^[0-9a-f]{64}$/);
    shared.exportPackHash = e.json.hashes.packHash;
    shared.exportManifestSha = e.json.hashes.manifestJson;
    shared.exportIndexSha = e.json.hashes.indexHtml;
  });

  it("a fresh export is deterministic for the same state", async () => {
    const e = await call(owner.url, "GET", `/api/export?client=lodge&week=${WEEK}`);
    expect(e.json.hashes.packHash).toBe(shared.exportPackHash);
    expect(e.json.hashes.manifestJson).toBe(shared.exportManifestSha);
  });

  it("bad requests are refused: a non-JSON body, a host other than 127.0.0.1, and an unknown client id", async () => {
    const bad = await fetch(owner.url + "/api/draft", { method: "POST", headers: { cookie: cookieOf(owner.url), origin: owner.url, "content-type": "application/json" }, body: "not json" });
    expect(bad.status).toBe(400);
    const hostStatus = await new Promise<number>((resolve, reject) => {
      const req = httpRequest({ host: "127.0.0.1", port: Number(new URL(owner.url).port), path: "/api/session", headers: { host: "evil.example" } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on("error", reject);
      req.end();
    });
    expect(hostStatus).toBe(403);
    const unknown = await call(owner.url, "GET", `/api/week?client=nosuch&week=${WEEK}`);
    expect(unknown.status).toBe(404);
  });

  it("owner stops cleanly so the Friends check and a fresh process run against the same file", async () => {
    await owner.close();
    expect(() => readFileSync(dbPath)).not.toThrow();
  });
});

describe("A9 pilot: Friends scope is enforced on the server, with no Lodge data reachable", () => {
  it("a Friends-only persona sees only its own client, is read-only, and gets the same not-found for Lodge as for an unknown id", async () => {
    friends = await startPilot({ dbPath, repoRoot, persona: "friends", port: 0 });
    const s = await call(friends.url, "GET", "/api/session");
    expect(s.json.persona).toBe("friends");
    expect(s.json.writable).toBe(false);
    expect(s.json.clients.map((c: any) => c.id)).toEqual(["friends"]);

    const lodgeWeek = await call(friends.url, "GET", `/api/week?client=lodge&week=${WEEK}`);
    const unknownWeek = await call(friends.url, "GET", `/api/week?client=nosuch&week=${WEEK}`);
    expect(lodgeWeek.status).toBe(404);
    expect(lodgeWeek.json).toEqual(unknownWeek.json);

    const lodgeExport = await call(friends.url, "GET", `/api/export?client=lodge&week=${WEEK}`);
    expect(lodgeExport.status).toBe(404);
  });

  it("Friends can read its own week and export, and none of the responses contain Lodge content", async () => {
    const own = await call(friends.url, "GET", `/api/week?client=friends&week=${WEEK}`);
    const exp = await call(friends.url, "GET", `/api/export?client=friends&week=${WEEK}`);
    expect(own.status).toBe(200);
    expect(exp.status).toBe(200);
    const session = await call(friends.url, "GET", "/api/session");
    for (const body of [JSON.stringify(own.json), JSON.stringify(exp.json), JSON.stringify(session.json)]) {
      expect(body).not.toMatch(/LDG-/);
      expect(body).not.toMatch(/Lodge|lodge/);
      expect(body).not.toContain(shared.reviewedRevisionId);
      expect(body).not.toContain(shared.decisionId);
    }
  });

  it("Friends cannot write, even with an id that exists in Lodge", async () => {
    const draft = await call(friends.url, "POST", "/api/draft", { client: "friends", week: WEEK });
    const approve = await call(friends.url, "POST", "/api/approval", { client: "lodge", pieceId: "LDG-03", revisionId: shared.reviewedRevisionId });
    expect(draft.status).toBe(405);
    expect(approve.status).toBe(405);
    await friends.close();
  });

  it("a fresh process reopens the same file and serves the same approved export", async () => {
    const out = join(dir, "reopen.json");
    const vitestMjs = join(repoRoot, "node_modules", "vitest", "vitest.mjs");
    execFileSync(process.execPath, [vitestMjs, "run", "tests/a9-pilot-reopen.test.ts"], {
      cwd: repoRoot,
      env: { ...process.env, A9_PILOT_REOPEN: "1", A9_PILOT_DB: dbPath, A9_PILOT_OUT: out },
      stdio: "pipe",
    });
    const child = JSON.parse(readFileSync(out, "utf8"));
    expect(child.pid).not.toBe(process.pid);
    expect(child.packHash).toBe(shared.exportPackHash);
    expect(child.manifestSha).toBe(shared.exportManifestSha);
    expect(child.indexSha).toBe(shared.exportIndexSha);
    expect(child.revisionIds).toEqual([shared.reviewedRevisionId]);
    expect(child.decisionId).toBe(shared.decisionId);
    expect(child.pieceStatuses).toEqual([["LDG-02", "blocked"], ["LDG-03", "approved"], ["LDG-04", "blocked"]]);
  });
});

describe("A9 pilot: a revision save keeps the validated title", () => {
  const titleDir = mkdtempSync(join(tmpdir(), "studio-a9-title-"));
  const titleDb = join(titleDir, "pilot.db");
  let server: PilotServer;

  beforeAll(async () => {
    initPilotStore(titleDb, repoRoot);
    server = await startPilot({ dbPath: titleDb, repoRoot, persona: "owner", port: 0 });
  });
  afterAll(async () => {
    await server?.close().catch(() => undefined);
    rmSync(titleDir, { recursive: true, force: true });
  });

  it("the saved title is returned with the new revision, and the week then points at that revision", async () => {
    const before = await call(server.url, "GET", `/api/week?client=lodge&week=${WEEK}`);
    const piece = before.json.pieces.find((p: any) => p.id === "LDG-03");
    const saved = await call(server.url, "POST", "/api/revision/save", {
      client: "lodge", pieceId: "LDG-03", baseRevisionId: piece.revision.id,
      title: "Synthetic title check", caption_en: "Synthetic caption for the title check.",
    });
    expect(saved.status).toBe(200);
    expect(saved.json.fields.title).toBe("Synthetic title check");
    const after = await call(server.url, "GET", `/api/week?client=lodge&week=${WEEK}`);
    expect(after.json.pieces.find((p: any) => p.id === "LDG-03").revision.id).toBe(saved.json.id);
  });

  it("a title that is not text is refused and the revision does not change", async () => {
    const before = await call(server.url, "GET", `/api/week?client=lodge&week=${WEEK}`);
    const piece = before.json.pieces.find((p: any) => p.id === "LDG-03");
    const notText = await call(server.url, "POST", "/api/revision/save", { client: "lodge", pieceId: "LDG-03", baseRevisionId: piece.revision.id, title: 42 });
    expect(notText.status).toBe(422);
    const after = await call(server.url, "GET", `/api/week?client=lodge&week=${WEEK}`);
    expect(after.json.pieces.find((p: any) => p.id === "LDG-03").revision.id).toBe(piece.revision.id);
  });
});

describe("A9 pilot: write requests are refused before any body is read; ordinary same-origin writes still work", () => {
  const originDir = mkdtempSync(join(tmpdir(), "studio-a9-origin-"));
  const originDb = join(originDir, "pilot.db");
  let server: PilotServer;

  beforeAll(async () => {
    initPilotStore(originDb, repoRoot);
    server = await startPilot({ dbPath: originDb, repoRoot, persona: "owner", port: 0 });
  });
  afterAll(async () => {
    await server?.close().catch(() => undefined);
    rmSync(originDir, { recursive: true, force: true });
  });

  // Raw HTTP, so the test controls exactly which metadata is sent. Returns the status only.
  function rawPost(headers: Record<string, string>, body: string): Promise<number> {
    const port = Number(new URL(server.url).port);
    return new Promise<number>((resolve, reject) => {
      // The cookie is sent so these refusals come from the write policy: a hostile page would carry the cookie too.
      const req = httpRequest({ host: "127.0.0.1", port, method: "POST", path: "/api/finding/decide", headers: { host: `127.0.0.1:${port}`, cookie: cookieOf(server.url), ...headers } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on("error", reject);
      req.end(body);
    });
  }
  const decision = { client: "lodge", findingId: "R-02", decision: "accepted" };
  const decisionOf = async () => {
    const w = await call(server.url, "GET", `/api/week?client=lodge&week=${WEEK}`);
    return w.json.findings.find((f: any) => f.id === "R-02").decision;
  };

  it("a missing Origin, a foreign Origin, a cross-site fetch and a wrong media type are all refused, and nothing is recorded", async () => {
    expect(await decisionOf()).toBe("undecided");
    const json = { "content-type": "application/json" };
    const body = JSON.stringify(decision);
    expect(await rawPost(json, body)).toBe(403);
    expect(await rawPost({ ...json, origin: "http://localhost:" + new URL(server.url).port }, body)).toBe(403);
    expect(await rawPost({ ...json, origin: server.url, "sec-fetch-site": "cross-site" }, body)).toBe(403);
    expect(await rawPost({ "content-type": "text/plain", origin: server.url }, body)).toBe(415);
    expect(await rawPost({ origin: server.url }, body)).toBe(415);
    expect(await decisionOf()).toBe("undecided");
  });

  it("a malformed JSON body is refused by the header policy before it is parsed: missing Origin gives 403, not the parser's 400", async () => {
    const json = { "content-type": "application/json" };
    expect(await rawPost(json, "{not json")).toBe(403);
    expect(await rawPost({ "content-type": "text/plain", origin: server.url }, "{not json")).toBe(415);
    expect(await decisionOf()).toBe("undecided");
  });

  it("an ordinary same-origin JSON write from the server's own origin is accepted and changes state", async () => {
    const res = await fetch(server.url + "/api/finding/decide", {
      method: "POST", headers: { cookie: cookieOf(server.url), origin: server.url, "content-type": "application/json" }, body: JSON.stringify(decision),
    });
    expect(res.status).toBe(200);
    expect(await decisionOf()).toBe("accepted");
  });
});
