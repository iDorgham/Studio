// A9 local pilot (STUDIO-P0-A9-WALKTHROUGH-01). Synthetic fixtures only. Loopback only. No provider, fetch, sending or credentials.
// Composition root: createStudio + the merged SQLite adapter + a fake text provider. The persona is fixed at launch on the
// server; the browser never supplies a member id, role or capability. Scope is enforced by the domain (forClient -> NotFoundError).
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import {
  CapabilityMissingError, ConflictError, ForbiddenError, NotFoundError, StoreError, ValidationError,
  createStudio,
  type FieldName, type Fields, type MemberId, type ProposalEntry, type SeedClient, type SeedFinding, type SeedPiece,
  type StudioStore, type TextProvider, type TextRequest,
} from "@studio/core";
import { initStudioStore, openStudioStore, validateProposal } from "@studio/adapters";
import { UI_PAGE } from "./page";
import { evaluateWriteRequest } from "./write-policy";

export const PILOT_WEEK = "2027-01-04";
export const SYNTHETIC_NOW = "2027-01-04T08:00:00+02:00";
export const FRIENDS_NAME = "Friends operator (synthetic staff)";
const FRIENDS_ID: MemberId = "friends-staff"; // a genuine synthetic human staff member, scoped by grants to Friends only
export const DRAFTER_NAME = "Drafter (synthetic agent)";
const OWNER_ID: MemberId = "owner";
const OWNER_NAME = "Owner (synthetic fixture)";
const CLIENT_LABELS: Record<string, string> = { lodge: "The Lodge (synthetic)", friends: "Friends Bar (synthetic)" };
const MAX_BODY = 16 * 1024;
const FIELD_NAMES: FieldName[] = ["title", "caption_en", "caption_ar"];

export type Persona = "owner" | "friends";

// ---- fixtures (same shape as packages/testing loaders; read from <repoRoot>/fixtures) ----
function readFixture(repoRoot: string, rel: string): string {
  return readFileSync(join(repoRoot, "fixtures", rel), "utf8");
}
function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (ch !== "\r") field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c !== ""));
}
function statusOf(raw: string): SeedPiece["status"] {
  if (/^blocked/i.test(raw)) return "blocked";
  if (/^ready for review/i.test(raw)) return "in_review";
  return "draft";
}
function loadPieces(csv: string): SeedPiece[] {
  const [header, ...rows] = parseCsv(csv);
  const col = (name: string) => header!.indexOf(name);
  return rows.map((r) => {
    const fields: Fields = { title: r[col("title")]!, caption_en: r[col("caption_en")]! };
    const ar = r[col("caption_ar_egyptian")]!;
    if (ar && !ar.startsWith("(")) fields.caption_ar = ar;
    return { id: r[col("id")]!, date: r[col("date")]!, format: r[col("format")]!, status: statusOf(r[col("status")]!), fields };
  });
}
function loadResearch(json: string): SeedFinding[] {
  const doc = JSON.parse(json) as { findings: Record<string, unknown>[] };
  return doc.findings.map((f) => ({
    id: f.id as string,
    category: f.category as SeedFinding["category"],
    finding: f.finding as string,
    evidenceState: f.evidence_state as SeedFinding["evidenceState"],
    confidence: f.confidence as SeedFinding["confidence"],
    source: f.source as SeedFinding["source"],
    published: f.published as string,
    accessed: f.accessed as string,
    caveat: f.caveat as string,
    suggestedAction: f.suggested_action as string,
    reviewBy: (f.review_by as string | null) ?? null,
  }));
}
function brandGuide(repoRoot: string, rel: string): string {
  return readFixture(repoRoot, `${rel}/brand-voice.json`) + "\n\nGold examples:\n" + readFixture(repoRoot, `${rel}/gold-examples.md`);
}
function seedFor(repoRoot: string): { members: { id: MemberId; name: string; role?: "owner" }[]; clients: SeedClient[] } {
  return {
    members: [{ id: OWNER_ID, name: OWNER_NAME, role: "owner" }, { id: FRIENDS_ID, name: FRIENDS_NAME }],
    clients: [
      { id: "lodge", label: CLIENT_LABELS.lodge!, brandGuide: brandGuide(repoRoot, "lodge"), pieces: loadPieces(readFixture(repoRoot, "lodge/pieces.csv")), findings: loadResearch(readFixture(repoRoot, "lodge/research-week-2027-01-04.json")), allowlist: [] },
      { id: "friends", label: CLIENT_LABELS.friends!, brandGuide: brandGuide(repoRoot, "friends"), pieces: loadPieces(readFixture(repoRoot, "friends/pieces.csv")), findings: [], allowlist: [] },
    ],
  };
}

// Deterministic fake provider. It only ever sees the targets the domain sends and returns synthetic text through the real validator.
const fakeText: TextProvider = {
  async generate(req: TextRequest): Promise<ProposalEntry[]> {
    const out = {
      proposals: req.targets.map((t) => ({
        pieceId: t.pieceId,
        fields: { caption_en: `SYNTHETIC draft for ${t.pieceId}: fixture line only.`, caption_ar: `(تجريبي) مسودة ${t.pieceId}: سطر من الفكستشر بس.` },
      })),
    };
    return validateProposal(out, req);
  },
};

function depsFor(store: StudioStore, repoRoot: string) {
  return { clock: { now: () => SYNTHETIC_NOW }, providers: { "fake-text": fakeText }, seed: seedFor(repoRoot), store };
}

/**
 * Creates the store file, seeds the synthetic fixtures (owner marked, Friends human staff unmarked), and grants staff Friends only.
 * Refuses an existing path.
 */
export function initPilotStore(dbPath: string, repoRoot: string): void {
  initStudioStore(dbPath);
  const store = openStudioStore(dbPath);
  try {
    const studio = createStudio(depsFor(store, repoRoot));
    studio.team.grant(OWNER_ID, FRIENDS_ID, "research.read", "friends");
    studio.team.grant(OWNER_ID, FRIENDS_ID, "content.draft", "friends");
    // The Lodge drafter is an agent: revisions it creates are attributed to it, and only a human can approve them.
    const drafter = studio.team.registerAgent(OWNER_ID, { name: DRAFTER_NAME, adapterId: "fake-text", accountableMemberId: OWNER_ID });
    studio.team.grant(OWNER_ID, drafter, "content.draft", "lodge");
  } finally {
    store.close();
  }
}


function resolveMemberId(store: StudioStore, name: string): MemberId {
  const m = store.loadOrg().members.find((x) => x.name === name);
  if (!m) throw new StoreError("corrupt");
  return m.id;
}

// ---- HTTP ----
class BadRequest extends Error { constructor(readonly status: number, message: string) { super(message); } }
class RefusedWrite extends Error { readonly status = 405; constructor() { super("Read-only persona: writes are not available"); } }

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(text);
}

function mapError(e: unknown): { status: number; body: Record<string, unknown> } {
  if (e instanceof RefusedWrite || e instanceof BadRequest) return { status: e.status, body: { error: e.message } };
  if (e instanceof NotFoundError) return { status: 404, body: { error: "Not found" } };
  if (e instanceof ForbiddenError || e instanceof CapabilityMissingError) return { status: 403, body: { error: e.message } };
  if (e instanceof ConflictError) return { status: 409, body: { error: e.message } };
  if (e instanceof ValidationError) return { status: 422, body: { error: e.message, fields: e.fields } };
  return { status: 500, body: { error: "Internal error" } };
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new BadRequest(413, "Body too large");
    chunks.push(chunk as Buffer);
  }
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { throw new BadRequest(400, "Body must be JSON"); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new BadRequest(400, "Body must be a JSON object");
  return parsed as Record<string, unknown>;
}

const textField = (b: Record<string, unknown>, key: string, max: number): string => {
  const v = b[key];
  if (typeof v !== "string" || v.length > max) throw new ValidationError([key], `${key} must be text up to ${max} characters`);
  return v;
};
const clientParam = (v: string | null): string => {
  if (!v || !/^[a-z]{1,32}$/.test(v)) throw new ValidationError(["client"], "client must be a short lowercase id");
  return v;
};
const weekParam = (v: string | null): string => {
  if (v !== PILOT_WEEK) throw new ValidationError(["week"], "Only the synthetic pilot week is available");
  return v;
};

// ---- access ----
// One random value per launch, kept in memory only. It says "this browser was given this run's link"; it never names a
// client, member or role, which stay fixed on the server.
const ACCESS_BYTES = 32;
const cookieName = (host: string) => `studio_pilot_${host.split(":")[1]}`; // cookies ignore ports, so the name carries it

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
function hasAccess(req: IncomingMessage, host: string, token: string): boolean {
  const prefix = `${cookieName(host)}=`;
  return (req.headers.cookie ?? "").split(";").map((c) => c.trim()).some((c) => c.startsWith(prefix) && sameSecret(c.slice(prefix.length), token));
}

const ACCESS_PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Opening Studio pilot</title><body><p role="status">Opening the local Studio pilot…</p><script>(function(){"use strict";var token=location.hash.slice(1);history.replaceState(null,"","/access");if(!/^[a-f0-9]{64}$/.test(token)){document.querySelector("p").textContent="This access link is missing or invalid.";return;}fetch("/api/session",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token:token})}).then(function(r){if(!r.ok)throw new Error();location.replace("/");}).catch(function(){document.querySelector("p").textContent="This access link is invalid or the pilot has stopped.";});})();</script></body></html>`;

/** The pilot only ever holds fixtures, so the file a viewer may pass around says so. packHash does not cover the HTML. */
const labelSynthetic = (html: string) =>
  html.replace("<body>", '<body>\n<p role="note" lang="en" dir="ltr"><strong>SYNTHETIC SAMPLE</strong> · invented fixture content · not sent or published</p>');

export interface PilotServer { url: string; entryUrl: string; persona: Persona; close(): Promise<void> }

/** Opens an initialized store and serves the pilot on 127.0.0.1. Never creates or seeds a store. */
export async function startPilot(opts: { dbPath: string; repoRoot: string; persona: Persona; port: number }): Promise<PilotServer> {
  const store = openStudioStore(opts.dbPath);
  if (!store.isSeeded()) { store.close(); throw new StoreError("missing"); }
  let actorId: MemberId;
  let drafterId: MemberId | null = null;
  try {
    actorId = opts.persona === "owner" ? OWNER_ID : resolveMemberId(store, FRIENDS_NAME);
    if (opts.persona === "owner") drafterId = resolveMemberId(store, DRAFTER_NAME);
  } catch (e) { store.close(); throw e; }
  const studio = createStudio(depsFor(store, opts.repoRoot));
  const scoped = (clientId: string) => studio.session(actorId).forClient(clientId);
  const writable = opts.persona === "owner";
  const accessToken = randomBytes(ACCESS_BYTES).toString("hex");

  // All API calls run one at a time in this process. The domain has no general concurrency guarantee.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(() => fn());
    queue = run.catch(() => undefined);
    return run;
  };

  const requireWritable = () => { if (!writable) throw new RefusedWrite(); };

  async function dispatch(method: string, url: URL, body: Record<string, unknown> | null): Promise<unknown> {
    const path = url.pathname;
    if (method === "GET" && path === "/api/session") {
      const clients = Object.keys(CLIENT_LABELS).filter((id) => { try { scoped(id); return true; } catch { return false; } })
        .map((id) => ({ id, label: CLIENT_LABELS[id] }));
      return { synthetic: true, persona: opts.persona, writable, week: PILOT_WEEK, clients };
    }
    if (method === "GET" && path === "/api/week") {
      const client = clientParam(url.searchParams.get("client"));
      const week = weekParam(url.searchParams.get("week"));
      const s = scoped(client);
      const pieces = s.listPieces(week).map((p) => {
        const rev = s.getRevision(p.latestRevisionId);
        const approval = s.approvals.get(p.id);
        return {
          id: p.id, date: p.date, format: p.format, status: p.status,
          approvedRevisionId: p.approvedRevisionId, reopenedFields: p.reopenedFields, reviewRequest: p.reviewRequest ?? null,
          revision: { id: rev.id, number: rev.number, fields: rev.fields, arabicReviewed: rev.arabicReviewed },
          approval: approval ? { id: approval.id, revisionId: approval.revisionId, approvedBy: approval.approvedBy, approvedAt: approval.approvedAt } : null,
          decisions: s.clientDecisions.list(p.id).map((d) => ({
            id: d.id, approvalId: d.approvalId, channel: d.channel, outcome: d.outcome, note: d.note,
            fieldsRequested: d.fieldsRequested, recordedAt: d.recordedAt,
          })),
        };
      });
      return { synthetic: true, client: { id: client, label: CLIENT_LABELS[client] }, week, pieces, findings: s.research.listFindings() };
    }
    if (method === "GET" && path === "/api/export") {
      const client = clientParam(url.searchParams.get("client"));
      const week = weekParam(url.searchParams.get("week"));
      const pack = scoped(client).exports.build(week);
      const manifestJson = pack.files["manifest.json"] ?? "";
      const indexHtml = labelSynthetic(pack.files["index.html"] ?? "");
      return {
        synthetic: true, client, week, manifest: pack.manifest, indexHtml,
        hashes: { manifestJson: sha(manifestJson), indexHtml: sha(indexHtml), packHash: pack.manifest.packHash },
      };
    }
    if (method !== "POST") throw new NotFoundError();
    if (path !== "/api/draft" && path !== "/api/finding/decide" && path !== "/api/revision/save" && path !== "/api/submit" && path !== "/api/review/request-changes" && path !== "/api/approval" && path !== "/api/arabic/review" && path !== "/api/decision") {
      throw new NotFoundError();
    }
    requireWritable();
    const b = body ?? {};
    if (path === "/api/draft") {
      const client = clientParam(textField(b, "client", 32));
      if (drafterId === null) throw new RefusedWrite();
      // Drafting runs as the synthetic drafter agent (server-side identity), not as the UI's persona.
      const created = await studio.session(drafterId).forClient(client).content.draftWeek({ weekStart: weekParam(textField(b, "week", 10)) });
      return { created: created.map((r) => ({ id: r.id, pieceId: r.pieceId, number: r.number, insightIds: r.insightIds, fields: r.fields })) };
    }
    if (path === "/api/finding/decide") {
      const s = scoped(clientParam(textField(b, "client", 32)));
      const decision = textField(b, "decision", 16);
      if (decision !== "accepted" && decision !== "rejected" && decision !== "held") throw new ValidationError(["decision"], "decision must be accepted, rejected or held");
      const f = s.research.decide(textField(b, "findingId", 32), decision as "accepted" | "rejected" | "held");
      return { id: f.id, decision: f.decision, decidedBy: f.decidedBy };
    }
    if (path === "/api/revision/save") {
      const s = scoped(clientParam(textField(b, "client", 32)));
      const fields: Partial<Fields> = {};
      if (b.caption_en !== undefined) fields.caption_en = textField(b, "caption_en", 1000);
      // Fields.title is a string with no product length rule in core, so only the type is checked here.
      if (b.title !== undefined) {
        if (typeof b.title !== "string") throw new ValidationError(["title"], "title must be text");
        fields.title = b.title;
      }
      if (b.caption_en !== undefined) fields.caption_en = textField(b, "caption_en", 1000);
      if (b.caption_ar !== undefined) fields.caption_ar = textField(b, "caption_ar", 1000);
      const rev = s.saveRevision(textField(b, "pieceId", 32), { baseRevisionId: textField(b, "baseRevisionId", 64), fields });
      return { id: rev.id, number: rev.number, arabicReviewed: rev.arabicReviewed, fields: rev.fields };
    }
    if (path === "/api/submit") {
      const s = scoped(clientParam(textField(b, "client", 32)));
      const piece = s.review.submit(textField(b, "pieceId", 32), textField(b, "revisionId", 64));
      return { id: piece.id, status: piece.status };
    }
    if (path === "/api/review/request-changes") {
      const s = scoped(clientParam(textField(b, "client", 32)));
      const piece = s.review.requestChanges(textField(b, "pieceId", 32), textField(b, "revisionId", 64), textField(b, "note", 500));
      return { id: piece.id, status: piece.status, reviewRequest: piece.reviewRequest ?? null };
    }
    if (path === "/api/approval") {
      const s = scoped(clientParam(textField(b, "client", 32)));
      const a = s.approvals.approve(textField(b, "pieceId", 32), textField(b, "revisionId", 64));
      return { id: a.id, pieceId: a.pieceId, revisionId: a.revisionId, approvedBy: a.approvedBy, approvedAt: a.approvedAt };
    }
    if (path === "/api/arabic/review") {
      const s = scoped(clientParam(textField(b, "client", 32)));
      const rev = s.arabic.markReviewed(textField(b, "revisionId", 64));
      return { id: rev.id, arabicReviewed: rev.arabicReviewed };
    }
    // /api/decision
    const s = scoped(clientParam(textField(b, "client", 32)));
    const outcome = textField(b, "outcome", 32);
    if (outcome !== "approved" && outcome !== "changes_requested" && outcome !== "no_response") throw new ValidationError(["outcome"], "outcome must be approved, changes_requested or no_response");
    const outcomeValue = outcome as "approved" | "changes_requested" | "no_response";
    const requested = Array.isArray(b.fieldsRequested) ? b.fieldsRequested : [];
    const fieldsRequested = requested.map((f) => {
      if (typeof f !== "string" || !FIELD_NAMES.includes(f as FieldName)) throw new ValidationError(["fieldsRequested"], "Unknown field");
      return f as FieldName;
    });
    // An empty list would reopen nothing and leave the piece impossible to edit.
    if (outcomeValue === "changes_requested" && fieldsRequested.length === 0) {
      throw new ValidationError(["fieldsRequested"], "Choose at least one field to reopen");
    }
    const d = s.clientDecisions.record({
      approvalId: textField(b, "approvalId", 64), channel: "whatsapp", outcome: outcomeValue, note: textField(b, "note", 500),
      evidence: "synthetic-local-record (nothing sent)", fieldsRequested,
    });
    return { id: d.id, channel: d.channel, outcome: d.outcome, fieldsRequested: d.fieldsRequested, recordedAt: d.recordedAt };
  }

  async function handle(req: IncomingMessage, res: ServerResponse, expectedHost: string): Promise<void> {
    if (req.headers.host !== expectedHost) { send(res, 403, { error: "Host not allowed" }); return; }
    if (req.method === "POST") {
      // Decided from headers alone, before any body is read or any mutation runs. The trusted origin comes from the bound
      // address and port this server listens on, never from the caller's Host or the UI.
      const verdict = evaluateWriteRequest({
        method: req.method,
        origin: req.headers.origin,
        contentType: req.headers["content-type"],
        contentEncoding: req.headers["content-encoding"],
        secFetchSite: req.headers["sec-fetch-site"],
      }, `http://${expectedHost}`);
      if (!verdict.allowed) {
        res.setHeader("connection", "close");
        send(res, verdict.status, { error: verdict.message });
        return;
      }
    }
    const url = new URL(req.url ?? "/", `http://${expectedHost}`);
    if (req.method === "GET" && url.pathname === "/access") {
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
      });
      res.end(ACCESS_PAGE);
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/session") {
      try {
        const body = await readJson(req);
        const offered = typeof body.token === "string" ? body.token : "";
        if (!sameSecret(offered, accessToken)) { send(res, 401, { error: "Access denied" }); return; }
        res.writeHead(204, { "cache-control": "no-store", "set-cookie": `${cookieName(expectedHost)}=${accessToken}; HttpOnly; SameSite=Strict; Path=/` });
        res.end();
      } catch (e) {
        const mapped = mapError(e);
        send(res, mapped.status, mapped.body);
      }
      return;
    }
    // Everything else, the page included, needs this run's cookie. Checked before any body is read.
    if (!hasAccess(req, expectedHost, accessToken)) {
      res.setHeader("connection", "close");
      send(res, 401, { error: "Access denied. Open Studio from the pilot's local browser window." });
      return;
    }
    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src 'self' about:; img-src 'self' data:",
      });
      res.end(UI_PAGE);
      return;
    }
    if (!url.pathname.startsWith("/api/")) { send(res, 404, { error: "Not found" }); return; }
    try {
      const body = req.method === "POST" ? await readJson(req) : null;
      const result = await serial(() => dispatch(req.method ?? "GET", url, body));
      send(res, 200, result);
    } catch (e) {
      const mapped = mapError(e);
      send(res, mapped.status, mapped.body);
    }
  }

  const server: Server = createServer((req, res) => {
    const addr = server.address() as AddressInfo | null;
    const expectedHost = `127.0.0.1:${addr?.port ?? 0}`;
    handle(req, res, expectedHost).catch(() => { if (!res.headersSent) send(res, 500, { error: "Internal error" }); else res.end(); });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port, "127.0.0.1", () => resolve());
  });
  const port = (server.address() as AddressInfo).port;
  let closed: Promise<void> | null = null;
  return {
    url: `http://127.0.0.1:${port}`,
    entryUrl: `http://127.0.0.1:${port}/access#${accessToken}`,
    persona: opts.persona,
    close: () => {
      closed ??= new Promise<void>((resolve) => {
        server.close(() => { store.close(); resolve(); });
        server.closeAllConnections();
      });
      return closed;
    },
  };
}
