import { readFileSync } from "node:fs";
import { createStudio } from "@studio/core";
import type { MemberId, Fields, PieceStatus, SeedClient, SeedFinding, SeedMember, SeedPiece, SourceFetcher, Studio, StudioStore, TextProvider, TextRequest, ProposalEntry } from "@studio/core";
import { buildFetcher, validateProposal, type FetchTransport } from "@studio/adapters";

export type { TextRequest } from "@studio/core";
export interface TestContext {
  studio: Studio;
  dorgham: MemberId;
  clock: { now(): string; set(iso: string): void };
  fakeText: { requests: TextRequest[]; nextOutput(o: unknown): void };
  fetchTransport: { requests: { method: string; url: string }[]; respond(url: string, r: { status: number; body?: string; headers?: Record<string, string> }): void };
}

const fixture = (rel: string) => readFileSync(new URL(`../../../fixtures/${rel}`, import.meta.url), "utf8");

/** RFC 4180-style CSV: quoted fields, doubled quotes, optional BOM. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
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

function statusOf(raw: string): PieceStatus {
  if (/^blocked/i.test(raw)) return "blocked";
  if (/^ready for review/i.test(raw)) return "in_review";
  return "draft"; // "Draft" and "Skip" (tracked, not drafted) both start as draft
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

/** Fake text provider: records each request, returns queued output through the real proposal validator. */
function fakeProvider(requests: TextRequest[], queue: unknown[]): TextProvider {
  return {
    async generate(req: TextRequest): Promise<ProposalEntry[]> {
      requests.push(req);
      const out = queue.length ? queue.shift() : { proposals: [] };
      return validateProposal(out, req);
    },
  };
}

/** Seeds: Dorgham (human, all approvals), clients "lodge" and "friends" loaded from fixtures/ (11 pieces each),
 *  Lodge research brief (R-01..R-05), a fake text adapter id "fake-text", a fake fetch transport. No agents registered. Clock default 2027-01-04T08:00:00+02:00. */
export function createTestStudio(opts: { now?: string; providers?: Record<string, TextProvider>; allowlist?: string[]; fetcher?: SourceFetcher; store?: StudioStore; members?: SeedMember[] } = {}): TestContext {
  let current = opts.now ?? "2027-01-04T08:00:00+02:00";
  const clock = { now: () => current, set(iso: string) { current = iso; } };
  const requests: TextRequest[] = [];
  const queue: unknown[] = [];
  const fakeText = { requests, nextOutput(o: unknown) { queue.push(o); } };

  const brand = (rel: string) => fixture(`${rel}/brand-voice.json`) + "\n\nGold examples:\n" + fixture(`${rel}/gold-examples.md`);
  const clients: SeedClient[] = [
    { id: "lodge", label: "The Lodge (synthetic)", brandGuide: brand("lodge"), pieces: loadPieces(fixture("lodge/pieces.csv")), findings: loadResearch(fixture("lodge/research-week-2027-01-04.json")), allowlist: opts.allowlist ?? ["venue.example"] },
    { id: "friends", label: "Friends Bar (synthetic)", brandGuide: brand("friends"), pieces: loadPieces(fixture("friends/pieces.csv")), findings: [], allowlist: [] },
  ];
  const requestsLog: { method: string; url: string }[] = [];
  const responses = new Map<string, { status: number; body?: string; headers?: Record<string, string> }>();
  const fetchTransport = {
    requests: requestsLog,
    respond(url: string, r: { status: number; body?: string; headers?: Record<string, string> }) { responses.set(url, r); },
  };
  const transport: FetchTransport = async (req) => {
    requestsLog.push({ method: req.method, url: req.url });
    const r = responses.get(req.url) ?? { status: 404 };
    return { status: r.status, body: r.body ?? "", headers: r.headers ?? {} };
  };
  const fetcher = opts.fetcher ?? buildFetcher({ allowlist: opts.allowlist ?? ["venue.example"], maxBytes: 100_000, cacheTtlMs: 60_000, now: clock.now, transport });

  const studio = createStudio({
    clock,
    providers: { "fake-text": fakeProvider(requests, queue), ...(opts.providers ?? {}) },
    seed: { members: [{ id: "dorgham", name: "Dorgham", role: "owner" }, ...(opts.members ?? [])], clients },
    fetcher,
    store: opts.store,
  });

  return { studio, dorgham: "dorgham", clock, fakeText, fetchTransport };
}
