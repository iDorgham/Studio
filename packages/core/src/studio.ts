import type {
  Approval, Capability, ClientDecision, ClientId, Comment, Decision, EvidenceState, ExportPack, Fields, FieldName,
  Finding, MemberId, Modules, Piece, PieceStatus, Proposal, ProposalSet, ReviewRequest, Revision, ScopedStudio, SeedClient,
  StudioDeps, Studio, StudioStore, StoredClientData, StoredOrg, TextProvider, TextRequest, SourceSnapshot,
} from "./contracts";
import { ConflictError, CapabilityMissingError, FetchRefusedError, ForbiddenError, NotFoundError, ValidationError } from "./errors";
import { canonicalJson, hashFields, sha256Hex } from "./hash";
import { renderExportHtml } from "./export-html";

const FIELDS: FieldName[] = ["title", "caption_en", "caption_ar"];
const CAPABILITIES: Capability[] = ["research.read", "content.draft", "media.generate"];
const CATEGORIES = ["market_trends", "seasonal_events", "competitor_observations", "client_performance"];
const EVIDENCE = ["verified", "operator-provided", "conflicting", "stale", "unverified-unavailable"];
const CONFIDENCE = ["high", "medium", "low"];
const CHANNELS = ["whatsapp", "email", "call"];
const OUTCOMES = ["approved", "changes_requested", "no_response"];

interface PieceState {
  id: string; clientId: ClientId; date: string; format: string; status: PieceStatus;
  latestRevisionId: string; approvedRevisionId: string | null; reopenedFields: FieldName[]; reviewRequest?: ReviewRequest;
}
interface ClientState {
  id: ClientId; label: string; brandGuide: string; allowlist: string[];
  pieces: Map<string, PieceState>; revisions: Map<string, Revision>; findings: Map<string, Finding>;
}
interface MemberState { id: MemberId; kind: "human" | "agent"; name: string; active: boolean; adapterId?: string; accountableMemberId?: MemberId }
interface Grant { memberId: MemberId; capability: Capability; clientId: ClientId }
interface ProposalState { proposal: Proposal; clientId: ClientId }

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
};
const freeze = <T extends object>(o: T): T => Object.freeze(o);
const definedFields = (f: Partial<Fields>): Partial<Fields> => {
  const out: Record<string, string> = {};
  for (const k of Object.keys(f) as FieldName[]) { const v = f[k]; if (v !== undefined) out[k] = v as string; }
  return out as Partial<Fields>;
};

export function createStudio(deps: StudioDeps): Studio {
  let counter = 0;
  const nextId = (prefix: string) => `${prefix}-${++counter}`;
  const now = () => deps.clock.now();
  const today = () => now().slice(0, 10);

  const members = new Map<MemberId, MemberState>();
  const owners = new Set<MemberId>(); // the explicit owner role; only humans can hold it
  const clients = new Map<ClientId, ClientState>();
  const grants: Grant[] = [];
  const approvals: Approval[] = [];
  const decisions: ClientDecision[] = [];
  const arabicReviewed = new Set<string>();
  const proposals = new Map<string, ProposalState>();

  // ---- persistence (active only when deps.store is injected; otherwise every mutation runs in memory as before) ----
  const orgData = (): StoredOrg => ({ members: [...members.values()].map((m) => ({ ...m })), grants: grants.map((g) => ({ ...g })), counter, owners: [...owners] });
  const clientData = (id: ClientId): StoredClientData => {
    const c = clients.get(id)!;
    const own = approvals.filter((a) => a.clientId === id);
    const ownIds = new Set(own.map((a) => a.id));
    return {
      def: { id: c.id, label: c.label, brandGuide: c.brandGuide, allowlist: [...c.allowlist] },
      pieces: [...c.pieces.values()].map((p) => ({ ...p, reopenedFields: [...p.reopenedFields] })),
      // arabicReviewed is derived from the review list below, so it is not stored with the revision.
      revisions: [...c.revisions.values()].map(({ id, pieceId, clientId, number, fields, contentHash, insightIds, createdBy, createdAt }) => ({
        id, pieceId, clientId, number, fields: { ...fields }, contentHash, insightIds: [...insightIds], createdBy, createdAt,
      })),
      findings: [...c.findings.values()].map((f) => ({ ...f })),
      approvals: own.map((a) => ({ ...a })),
      decisions: decisions.filter((d) => ownIds.has(d.approvalId)).map((d) => ({ ...d, fieldsRequested: [...d.fieldsRequested] })),
      arabicReviewed: [...arabicReviewed].filter((rid) => c.revisions.has(rid)),
    };
  };
  const persist = (scope: ClientId | null) => {
    if (!deps.store) return;
    deps.store.commit({ org: orgData(), clients: scope !== null ? [clientData(scope)] : [] });
  };
  type Snapshot = {
    counter: number; members: [MemberId, MemberState][]; owners: MemberId[]; grants: Grant[]; approvals: Approval[]; decisions: ClientDecision[];
    arabic: string[]; proposals: [string, ProposalState][];
    client?: { c: ClientState; pieces: [string, PieceState][]; revisions: [string, Revision][]; findings: [string, Finding][] };
  };
  const snapshot = (scope: ClientId | null): Snapshot => {
    const snap: Snapshot = {
      counter,
      members: [...members].map(([k, v]): [MemberId, MemberState] => [k, { ...v }]),
      owners: [...owners],
      grants: grants.map((g) => ({ ...g })),
      approvals: [...approvals], decisions: [...decisions], arabic: [...arabicReviewed],
      proposals: [...proposals].map(([k, v]): [string, ProposalState] => [k, v]),
    };
    if (scope !== null) {
      const c = clients.get(scope)!;
      snap.client = {
        c,
        pieces: [...c.pieces].map(([k, v]): [string, PieceState] => [k, { ...v, reopenedFields: [...v.reopenedFields] }]),
        revisions: [...c.revisions],
        findings: [...c.findings].map(([k, v]): [string, Finding] => [k, { ...v }]),
      };
    }
    return snap;
  };
  const restore = (s: Snapshot) => {
    counter = s.counter;
    members.clear();
    for (const [k, v] of s.members) members.set(k, { ...v });
    owners.clear();
    for (const id of s.owners) owners.add(id);
    grants.splice(0, grants.length, ...s.grants.map((g) => ({ ...g })));
    approvals.splice(0, approvals.length, ...s.approvals);
    decisions.splice(0, decisions.length, ...s.decisions);
    arabicReviewed.clear();
    for (const x of s.arabic) arabicReviewed.add(x);
    proposals.clear();
    for (const [k, v] of s.proposals) proposals.set(k, v);
    if (s.client) {
      const { c } = s.client;
      c.pieces.clear();
      for (const [k, v] of s.client.pieces) c.pieces.set(k, { ...v, reopenedFields: [...v.reopenedFields] });
      c.revisions.clear();
      for (const [k, v] of s.client.revisions) c.revisions.set(k, v);
      c.findings.clear();
      for (const [k, v] of s.client.findings) c.findings.set(k, { ...v });
    }
  };
  // A failed commit (or a failed mutation) restores the in-memory state from before the call and rethrows.
  const transact = <T>(scope: ClientId | null, fn: () => T): T => {
    if (!deps.store) return fn();
    const snap = snapshot(scope);
    try { const result = fn(); persist(scope); return result; }
    catch (e) { restore(snap); throw e; }
  };
  const transactAsync = async <T>(scope: ClientId | null, fn: () => Promise<T>): Promise<T> => {
    if (!deps.store) return fn();
    const snap = snapshot(scope);
    try { const result = await fn(); persist(scope); return result; }
    catch (e) { restore(snap); throw e; }
  };
  function hydrate(store: StudioStore) {
    const org = store.loadOrg();
    counter = org.counter;
    for (const m of org.members) members.set(m.id, { ...m });
    for (const id of org.owners ?? []) owners.add(id);
    grants.push(...org.grants.map((g) => ({ ...g })));
    for (const id of store.clientIds()) {
      const d = store.loadClient(id);
      const c: ClientState = { id: d.def.id, label: d.def.label, brandGuide: d.def.brandGuide, allowlist: [...d.def.allowlist], pieces: new Map(), revisions: new Map(), findings: new Map() };
      for (const p of d.pieces) c.pieces.set(p.id, { ...p, reopenedFields: [...p.reopenedFields] });
      for (const r of d.revisions) c.revisions.set(r.id, freeze({ ...r, fields: freeze({ ...r.fields }), insightIds: freeze([...r.insightIds]) as string[], arabicReviewed: false }));
      for (const f of d.findings) c.findings.set(f.id, { ...f });
      for (const a of d.approvals) approvals.push(freeze({ ...a }));
      for (const x of d.decisions) decisions.push(freeze({ ...x, fieldsRequested: freeze([...x.fieldsRequested]) as FieldName[] }));
      for (const rid of d.arabicReviewed) arabicReviewed.add(rid);
      clients.set(c.id, c);
    }
  }

  // ---- seed, or load from an injected store that was already seeded ----
  if (deps.store && deps.store.isSeeded()) {
    hydrate(deps.store);
  } else {
    // P0 has exactly one owner: the Arabic reviewer is that owner. A fresh seed with zero owners would leave every client
    // without owner access and with no runtime recovery, so it is refused as well as a second owner.
    const seedOwners = deps.seed.members.filter((m) => m.role === "owner");
    if (seedOwners.length !== 1) throw new ValidationError(seedOwners.map((m) => m.id), "P0 requires exactly one owner");
    for (const m of deps.seed.members) {
      members.set(m.id, { id: m.id, kind: "human", name: m.name, active: true });
      if (m.role === "owner") owners.add(m.id);
    }
    for (const c of deps.seed.clients) loadClient(c);
    if (deps.store) deps.store.commit({ org: orgData(), clients: [...clients.keys()].map((id) => clientData(id)), seeded: true });
  }

  function loadClient(c: SeedClient) {
    const state: ClientState = { id: c.id, label: c.label, brandGuide: c.brandGuide, allowlist: (c.allowlist ?? []).map((h) => h.toLowerCase()), pieces: new Map(), revisions: new Map(), findings: new Map() };
    for (const p of c.pieces) {
      const rev = makeRevision(c.id, p.id, 1, p.fields, [], "system:fixture", "1970-01-01T00:00:00Z");
      state.revisions.set(rev.id, rev);
      state.pieces.set(p.id, { id: p.id, clientId: c.id, date: p.date, format: p.format, status: p.status, latestRevisionId: rev.id, approvedRevisionId: null, reopenedFields: [] });
    }
    for (const f of c.findings) state.findings.set(f.id, { ...f, decision: "undecided" });
    clients.set(c.id, state);
  }

  function makeRevision(clientId: ClientId, pieceId: string, number: number, fields: Partial<Fields>, insightIds: string[], by: MemberId, at: string): Revision {
    const f = definedFields(fields) as Fields;
    return freeze({
      id: nextId("REV"), pieceId, clientId, number, fields: freeze({ ...f }), contentHash: hashFields(f),
      insightIds: freeze([...insightIds]) as string[], createdBy: by, createdAt: at, arabicReviewed: false,
    });
  }

  // ---- scope and authority ----
  const member = (id: MemberId): MemberState => {
    const m = members.get(id);
    if (!m) throw new NotFoundError();
    return m;
  };
  const isHuman = (id: MemberId) => member(id).kind === "human";
  // Only the explicit owner has implicit access. Every other member, human or agent, is in a client only through a grant there.
  const isOwner = (id: MemberId) => members.has(id) && owners.has(id) && isHuman(id);
  const isMember = (id: MemberId, clientId: ClientId) =>
    members.has(id) && clients.has(clientId) && (isOwner(id) || grants.some((g) => g.memberId === id && g.clientId === clientId));
  function scopeClient(actor: MemberId, clientId: ClientId): ClientState {
    if (!members.has(actor) || !isMember(actor, clientId)) throw new NotFoundError();
    return clients.get(clientId)!;
  }
  const scopePiece = (c: ClientState, pieceId: string): PieceState => {
    const p = c.pieces.get(pieceId);
    if (!p) throw new NotFoundError();
    return p;
  };
  const scopeRevision = (c: ClientState, id: string): Revision => {
    const r = c.revisions.get(id);
    if (!r) throw new NotFoundError();
    return r;
  };
  const requireHuman = (actor: MemberId) => { if (!isHuman(actor)) throw new ForbiddenError("Only a human can do this"); };
  const requireOwner = (actor: MemberId) => { if (!isOwner(actor)) throw new ForbiddenError("Only the owner can administer the organization"); };
  const actorHas = (actor: MemberId, clientId: ClientId, cap: Capability) =>
    isOwner(actor) || (grants.some((g) => g.memberId === actor && g.clientId === clientId && g.capability === cap) && member(actor).active);
  const requireActor = (actor: MemberId, clientId: ClientId, cap: Capability) => {
    if (!actorHas(actor, clientId, cap)) throw new ForbiddenError(`Actor lacks ${cap}`);
  };
  // Internal review note: visible only to the owner and to humans holding content.draft in that client.
  // Agents and read-only in-scope members never see it. Evaluated per call, so a paused grant hides it at once.
  const canSeeReviewNote = (actor: MemberId, clientId: ClientId) => isHuman(actor) && actorHas(actor, clientId, "content.draft");
  const holders = (clientId: ClientId, cap: Capability): MemberState[] =>
    grants.filter((g) => g.clientId === clientId && g.capability === cap)
      .map((g) => members.get(g.memberId)!).filter((m, i, a) => m.active && a.indexOf(m) === i);
  const requireModule = (clientId: ClientId, cap: Capability) => {
    if (holders(clientId, cap).length === 0) throw new CapabilityMissingError(cap);
  };
  const providerFor = (clientId: ClientId, cap: Capability): TextProvider => {
    // A human grant has no adapter, so use the first active holder that has a configured provider.
    for (const h of holders(clientId, cap)) {
      const provider = h.adapterId ? deps.providers[h.adapterId] : undefined;
      if (provider) return provider;
    }
    throw new CapabilityMissingError(cap);
  };

  // ---- research ----
  function effectiveState(f: Finding): EvidenceState {
    if (f.evidenceState === "verified" && f.reviewBy && today() > f.reviewBy) return "stale";
    return f.evidenceState;
  }
  const findingView = (f: Finding): Finding => freeze({ ...f, evidenceState: effectiveState(f) });

  // ---- revisions ----
  const revisionView = (c: ClientState, r: Revision): Revision => freeze({ ...r, arabicReviewed: arabicReviewed.has(r.id) });
  // The stored review record is dropped unless the caller is allowed to see the internal note (projection, not UI hiding).
  // A permitted view gets a detached, frozen copy, so neither a live nor a reopened stored record can be changed through it.
  const pieceView = (p: PieceState, showReviewNote: boolean): Piece => {
    const { reviewRequest, ...rest } = p;
    return freeze({
      ...rest,
      reopenedFields: freeze([...p.reopenedFields]) as FieldName[],
      ...(showReviewNote && reviewRequest ? { reviewRequest: freeze({ ...reviewRequest }) } : {}),
    });
  };

  function saveInternal(c: ClientState, ps: PieceState, actor: MemberId, input: { baseRevisionId: string; fields: Partial<Fields>; insightIds?: string[] }): Revision {
    const latest = c.revisions.get(ps.latestRevisionId)!;
    if (input.baseRevisionId !== latest.id) throw new ConflictError("Base revision is not the latest; reload before saving");
    const bad = Object.keys(input.fields).filter((k) => !FIELDS.includes(k as FieldName));
    if (bad.length) throw new ValidationError(bad, "Unknown field");
    for (const k of Object.keys(input.fields) as FieldName[]) {
      const v = input.fields[k];
      if (v !== undefined && typeof v !== "string") throw new ValidationError([k], "Field must be text");
    }
    if (ps.status === "changes_requested") {
      const outside = Object.keys(input.fields).filter((k) => input.fields[k as FieldName] !== undefined && !ps.reopenedFields.includes(k as FieldName));
      if (outside.length) throw new ValidationError(outside, "Only the reopened fields can change");
    }
    const merged: Partial<Fields> = { ...latest.fields, ...definedFields(input.fields) };
    if (merged.caption_ar === "") delete merged.caption_ar;
    if (hashFields(merged) === latest.contentHash) return revisionView(c, latest); // no-op
    const rev = makeRevision(c.id, ps.id, latest.number + 1, merged, input.insightIds ?? [], actor, now());
    c.revisions.set(rev.id, rev);
    ps.latestRevisionId = rev.id;
    // A save never submits: an edit to a live or requested-changes piece returns it to draft until explicit submit. Blocked stays blocked.
    if (ps.status !== "blocked") ps.status = "draft";
    ps.reopenedFields = [];
    return revisionView(c, rev);
  }

  // ---- export ----
  const inWeek = (date: string, weekStart: string) => date >= weekStart && date <= addDays(weekStart, 6);

  function buildPack(c: ClientState, weekStart: string): ExportPack {
    const rows: ExportPack["manifest"]["revisions"] = [];
    const skipped: ExportPack["manifest"]["skipped"] = [];
    const week = [...c.pieces.values()].filter((p) => inWeek(p.date, weekStart)).sort((a, b) => a.id.localeCompare(b.id));
    for (const p of week) {
      if (p.status === "blocked") { skipped.push({ pieceId: p.id, reason: "blocked" }); continue; }
      if (p.status !== "approved" || p.approvedRevisionId === null || p.approvedRevisionId !== p.latestRevisionId) {
        skipped.push({ pieceId: p.id, reason: "not_approved" }); continue;
      }
      const rev = c.revisions.get(p.latestRevisionId)!;
      const approval = [...approvals].reverse().find((a) => a.revisionId === rev.id);
      const decision = approval ? [...decisions].reverse().find((d) => d.approvalId === approval.id) : undefined;
      rows.push({
        pieceId: p.id, revisionId: rev.id, contentHash: rev.contentHash, status: "approved",
        fields: { ...rev.fields }, insightIds: [...rev.insightIds], evidence: [...rev.insightIds],
        ...(decision ? { clientDecisionId: decision.id } : {}),
      });
    }
    const packHash = sha256Hex(canonicalJson({ clientId: c.id, weekStart, revisions: rows, skipped }));
    const manifest: ExportPack["manifest"] = { clientId: c.id, weekStart, timezone: "Africa/Cairo", packHash, revisions: rows, skipped };
    const pack: ExportPack = { manifest, files: {} };
    pack.files = {
      "manifest.json": JSON.stringify(manifest, null, 2) + "\n",
      "index.html": renderExportHtml({ manifest, files: {} }),
    };
    return pack;
  }

  // ---- scoped view ----
  function buildScoped(actor: MemberId, c: ClientState): ScopedStudio {
    const clientId = c.id;
    const pieces = () => [...c.pieces.values()].sort((a, b) => a.id.localeCompare(b.id));

    const runProvider = async (cap: Capability, req: TextRequest) => {
      const provider = providerFor(clientId, cap);
      return provider.generate(req);
    };

    const api: ScopedStudio = {
      clientId,
      listPieces(weekStart?: string) {
        return pieces().filter((p) => !weekStart || inWeek(p.date, weekStart)).map((p) => pieceView(p, canSeeReviewNote(actor, clientId)));
      },
      getPiece(id) { return pieceView(scopePiece(c, id), canSeeReviewNote(actor, clientId)); },
      getRevision(id) { return revisionView(c, scopeRevision(c, id)); },
      saveRevision(pieceId, input) {
        requireActor(actor, clientId, "content.draft");
        const ps = scopePiece(c, pieceId);
        return saveInternal(c, ps, actor, input);
      },
      research: {
        listFindings() { return [...c.findings.values()].map(findingView); },
        addFinding(input) {
          requireActor(actor, clientId, "research.read");
          return findingView(addFindingIn(c, input));
        },
        async fetchSource(input) {
          requireActor(actor, clientId, "research.read");
          const isText = (v: unknown) => typeof v === "string" && v.trim().length > 0;
          const missing: string[] = [];
          if (!isText(input.url)) missing.push("url");
          if (!isText(input.finding)) missing.push("finding");
          if (!CATEGORIES.includes(input.category)) missing.push("category");
          for (const k of ["title", "caveat"] as const) if (input[k] !== undefined && !isText(input[k])) missing.push(k);
          if (missing.length) throw new ValidationError(missing, "Fetch needs a url, a finding and a category; optional title and caveat must be nonblank text");
          if (!deps.fetcher) throw new CapabilityMissingError("research.read");
          let requestedHost: string;
          try { requestedHost = new URL(input.url).hostname; } catch { throw new ValidationError(["url"], "Fetch needs a valid URL"); }
          // Per-client allowlist, checked before any request. Exact host or subdomain only.
          if (!c.allowlist.some((d) => requestedHost === d || requestedHost.endsWith("." + d))) throw new FetchRefusedError("domain_not_allowlisted");
          const snap = await deps.fetcher.fetchSnapshot(input.url); // refusals throw FetchRefusedError; nothing is saved
          const host = new URL(snap.url).hostname;
          const f = addFindingIn(c, {
            category: input.category, finding: input.finding, evidenceState: "unverified-unavailable", confidence: "low",
            source: { title: input.title ?? snap.url, publisher: host, locator: snap.url }, published: "unknown", accessed: today(),
            caveat: input.caveat ?? "Fetched public page, not verified by the operator. Excerpt is untrusted text.",
            suggestedAction: "Operator to verify before any claim relies on it.", reviewBy: null,
          }, snap);
          return findingView(f);
        },
        decide(findingId, decision, note) {
          requireHuman(actor);
          const f = c.findings.get(findingId);
          if (!f) throw new NotFoundError();
          f.decision = decision;
          f.decidedBy = actor;
          f.decidedAt = now();
          if (note !== undefined) f.decisionNote = note;
          return findingView(f);
        },
      },
      claims: {
        validate({ evidenceIds }) {
          if (evidenceIds.length === 0) return { ok: false, reason: "evidence_missing" as const };
          for (const id of evidenceIds) {
            const f = c.findings.get(id);
            if (!f) return { ok: false, reason: "evidence_missing" as const };
            if (effectiveState(f) !== "verified") return { ok: false, reason: "evidence_not_verified" as const };
          }
          return { ok: true };
        },
      },
      content: {
        async draftWeek({ weekStart }) {
          requireActor(actor, clientId, "content.draft");
          requireModule(clientId, "content.draft");
          const accepted = [...c.findings.values()].filter((f) => f.decision === "accepted");
          const acceptedIds = accepted.map((f) => f.id);
          const targets = pieces()
            .filter((p) => inWeek(p.date, weekStart) && p.status === "draft")
            .map((p) => ({ pieceId: p.id, fields: ["caption_en", "caption_ar"] as (keyof Fields)[] }));
          if (targets.length === 0) return [];
          const req: TextRequest = {
            instructions: draftInstructions(c),
            untrustedData: accepted.map((f) => `${f.id}: ${f.finding} [state: ${effectiveState(f)}; confidence: ${f.confidence}] caveat: ${f.caveat}`),
            targets,
            insightIds: acceptedIds,
          };
          const entries = await runProvider("content.draft", req);
          const created: Revision[] = [];
          for (const e of entries) {
            const ps = scopePiece(c, e.pieceId);
            created.push(saveInternal(c, ps, actor, { baseRevisionId: ps.latestRevisionId, fields: e.fields, insightIds: acceptedIds }));
          }
          return created;
        },
        async applyComments(comments: Comment[]): Promise<ProposalSet> {
          requireActor(actor, clientId, "content.draft");
          requireModule(clientId, "content.draft");
          comments.forEach((cm) => {
            scopePiece(c, cm.pieceId);
            if (!FIELDS.includes(cm.field)) throw new ValidationError([cm.field], "Unknown field");
          });
          const groups = new Map<string, number[]>();
          comments.forEach((cm, i) => {
            const k = `${cm.pieceId}\u0000${cm.field}`;
            groups.set(k, [...(groups.get(k) ?? []), i]);
          });
          const conflicts: ProposalSet["conflicts"] = [];
          const conflicted = new Set<string>();
          for (const [k, idx] of groups) {
            if (idx.length > 1) {
              const [pieceId, field] = k.split("\u0000") as [string, FieldName];
              conflicts.push({ pieceId, field, commentIndexes: idx });
              conflicted.add(k);
            }
          }
          const targetMap = new Map<string, (keyof Fields)[]>();
          for (const k of groups.keys()) {
            if (conflicted.has(k)) continue;
            const [pieceId, field] = k.split("\u0000") as [string, keyof Fields];
            targetMap.set(pieceId, [...(targetMap.get(pieceId) ?? []), field]);
          }
          const targets = [...targetMap].map(([pieceId, fields]) => ({ pieceId, fields }));
          if (targets.length === 0) return { proposals: [], conflicts };
          const current = (pieceId: string, field: keyof Fields) => (c.revisions.get(scopePiece(c, pieceId).latestRevisionId)!.fields[field] ?? "");
          const req: TextRequest = {
            instructions: draftInstructions(c),
            untrustedData: [
              ...comments.map((cm) => `Comment on ${cm.pieceId} ${cm.field}: ${cm.instruction}`),
              ...targets.flatMap((t) => t.fields.map((f) => `Current ${t.pieceId} ${f}: ${current(t.pieceId, f)}`)),
            ],
            targets,
            insightIds: [],
          };
          const entries = await runProvider("content.draft", req);
          const out: Proposal[] = [];
          for (const e of entries) {
            for (const [field, after] of Object.entries(e.fields) as [FieldName, string][]) {
              if (conflicted.has(`${e.pieceId}\u0000${field}`)) continue;
              const p: Proposal = { id: nextId("P"), pieceId: e.pieceId, field, before: current(e.pieceId, field), after };
              proposals.set(p.id, { proposal: p, clientId });
              out.push(p);
            }
          }
          return { proposals: out, conflicts };
        },
        acceptProposal(proposalId) {
          requireActor(actor, clientId, "content.draft");
          requireModule(clientId, "content.draft");
          const st = proposals.get(proposalId);
          if (!st || st.clientId !== clientId) throw new NotFoundError();
          const p = st.proposal;
          const ps = scopePiece(c, p.pieceId);
          const latest = c.revisions.get(ps.latestRevisionId)!;
          if ((latest.fields[p.field] ?? "") !== p.before) throw new ConflictError("Proposal is stale; the field changed");
          const rev = saveInternal(c, ps, actor, { baseRevisionId: latest.id, fields: { [p.field]: p.after }, insightIds: [...latest.insightIds] });
          proposals.delete(proposalId);
          return rev;
        },
      },
      arabic: {
        markReviewed(revisionId) {
          // P0: the Arabic reviewer is the owner only. Staff and agents cannot set the flag, even inside their own scope.
          if (!isOwner(actor)) throw new ForbiddenError("Only the owner can mark Arabic reviewed in P0");
          const r = scopeRevision(c, revisionId);
          const ps = scopePiece(c, r.pieceId);
          if (!r.fields.caption_ar) throw new ValidationError(["caption_ar"], "No Arabic text to review");
          if (ps.latestRevisionId !== r.id) throw new ConflictError("Only the latest revision can be reviewed");
          arabicReviewed.add(r.id);
          return revisionView(c, r);
        },
      },
      review: {
        // Explicit submit of the exact latest draft. Saving never does this; submitting is not approval.
        submit(pieceId, revisionId) {
          requireActor(actor, clientId, "content.draft");
          const ps = scopePiece(c, pieceId);
          if (ps.latestRevisionId !== revisionId) throw new ConflictError("Only the latest revision can be submitted");
          // After changes were requested, the same revision cannot satisfy resubmit: an edit must create a new revision first.
          if (ps.reviewRequest?.revisionId === revisionId) throw new ConflictError("Changes were requested on this revision; edit it before resubmitting");
          if (ps.status === "in_review") return pieceView(ps, canSeeReviewNote(actor, clientId));
          if (ps.status !== "draft") throw new ConflictError("Only a draft can be submitted for review");
          ps.status = "in_review";
          return pieceView(ps, canSeeReviewNote(actor, clientId));
        },
        // Owner-only internal request for changes on the exact in-review latest revision. Creates no revision and does not
        // touch client decisions; the piece returns to draft and the note is kept with the requesting owner and time.
        requestChanges(pieceId, revisionId, note) {
          const ps = scopePiece(c, pieceId);
          if (!isOwner(actor)) throw new ForbiddenError("Only the owner can request changes in P0");
          const text = typeof note === "string" ? note.trim() : "";
          if (text.length === 0) throw new ValidationError(["note"], "A review note is required");
          if (text.length > 500) throw new ValidationError(["note"], "A review note can be at most 500 characters");
          if (ps.latestRevisionId !== revisionId) throw new ConflictError("Only the latest revision can have changes requested");
          if (ps.status !== "in_review") throw new ConflictError("Changes can only be requested on a revision in review");
          ps.reviewRequest = freeze({ revisionId, note: text, requestedBy: actor, requestedAt: now() });
          ps.status = "draft";
          return pieceView(ps, canSeeReviewNote(actor, clientId));
        },
      },
      approvals: {
        approve(pieceId, revisionId) {
          const ps = scopePiece(c, pieceId);
          const r = scopeRevision(c, revisionId);
          if (r.pieceId !== pieceId) throw new NotFoundError();
          // P0 pilot: final approval is reserved to the owner (spec section 5, 2026-12-05). Arabic review rules are unchanged below.
          if (!isOwner(actor)) throw new ForbiddenError("Only the owner can give final approval in P0");
          const existing = approvals.find((a) => a.pieceId === pieceId && a.revisionId === revisionId);
          if (existing && ps.approvedRevisionId === revisionId && ps.status === "approved") return existing;
          if (ps.status === "blocked") throw new ConflictError("Blocked piece cannot be approved");
          if (ps.latestRevisionId !== revisionId) throw new ConflictError("Only the latest revision can be approved");
          if (ps.reviewRequest?.revisionId === revisionId) throw new ConflictError("Changes were requested on this revision; a new revision must be approved");
          // Arabic text is a draft until a human reviews this exact revision. English-only revisions are not affected.
          if (r.fields.caption_ar && !arabicReviewed.has(r.id)) throw new ConflictError("Arabic review is required for this exact revision before approval");
          const a: Approval = freeze({
            id: nextId("APR"), clientId, pieceId, revisionId, contentHash: r.contentHash,
            approvedBy: actor, approvedAt: now(), policyVersion: "p0-1",
          });
          approvals.push(a);
          ps.status = "approved";
          ps.approvedRevisionId = revisionId;
          ps.reopenedFields = [];
          return a;
        },
        get(pieceId) {
          scopePiece(c, pieceId);
          const list = approvals.filter((a) => a.clientId === clientId && a.pieceId === pieceId);
          return list.length ? list[list.length - 1]! : null;
        },
      },
      clientDecisions: {
        record(input) {
          requireHuman(actor);
          const approval = approvals.find((a) => a.id === input.approvalId && a.clientId === clientId);
          if (!approval) throw new NotFoundError();
          // Revision integrity: a decision applies only to the piece's current revision. A superseded approval stays on its old
          // revision, so the decision is refused before anything is recorded or any piece state changes.
          if (approval.revisionId !== scopePiece(c, approval.pieceId).latestRevisionId) {
            throw new ConflictError("This approval is for an earlier revision; a decision can only be recorded on the current revision");
          }
          if (!CHANNELS.includes(input.channel)) throw new ValidationError(["channel"]);
          if (!OUTCOMES.includes(input.outcome)) throw new ValidationError(["outcome"]);
          const requested = (input.fieldsRequested ?? FIELDS) as FieldName[];
          const badFields = requested.filter((f) => !FIELDS.includes(f));
          if (badFields.length) throw new ValidationError(badFields, "Unknown field");
          const ordered = FIELDS.filter((f) => requested.includes(f));
          const d: ClientDecision = freeze({
            id: nextId("CD"), approvalId: approval.id, channel: input.channel, outcome: input.outcome, note: input.note,
            ...(input.evidence !== undefined ? { evidence: input.evidence } : {}),
            fieldsRequested: freeze(input.outcome === "changes_requested" ? ordered : []) as FieldName[],
            recordedBy: actor, recordedAt: now(),
          });
          decisions.push(d);
          if (input.outcome === "changes_requested") {
            const ps = scopePiece(c, approval.pieceId);
            ps.status = "changes_requested";
            ps.reopenedFields = ordered;
          }
          return d;
        },
        list(pieceId) {
          requireHuman(actor);
          scopePiece(c, pieceId);
          const own = new Set(approvals.filter((a) => a.clientId === clientId && a.pieceId === pieceId).map((a) => a.id));
          return decisions.filter((d) => own.has(d.approvalId));
        },
      },
      exports: {
        build(weekStart) { return buildPack(c, weekStart); },
      },
    };
    // Mutations run as transactions when a store is injected. Reads are not wrapped.
    const sync = <A extends unknown[], R>(fn: (...a: A) => R) => (...a: A): R => transact(clientId, () => fn(...a));
    const asyncFn = <A extends unknown[], R>(fn: (...a: A) => Promise<R>) => (...a: A): Promise<R> => transactAsync(clientId, () => fn(...a));
    api.saveRevision = sync(api.saveRevision);
    api.research.addFinding = sync(api.research.addFinding);
    api.research.decide = sync(api.research.decide);
    api.research.fetchSource = asyncFn(api.research.fetchSource);
    api.content.draftWeek = asyncFn(api.content.draftWeek);
    api.content.applyComments = asyncFn(api.content.applyComments); // allocates P-* ids, so its counter must commit
    api.content.acceptProposal = sync(api.content.acceptProposal);
    api.arabic.markReviewed = sync(api.arabic.markReviewed);
    api.review.submit = sync(api.review.submit);
    api.review.requestChanges = sync(api.review.requestChanges);
    api.approvals.approve = sync(api.approvals.approve);
    api.clientDecisions.record = sync(api.clientDecisions.record);
    return api;
  }

  /** Validates citation fields and stores a finding. `snapshot` is set only by fetchSource, never by callers. */
  function addFindingIn(c: ClientState, input: Partial<Omit<Finding, "id" | "decision" | "snapshot">>, snapshot?: SourceSnapshot): Finding {
  const required = ["category", "finding", "source", "accessed", "evidenceState", "confidence", "caveat", "suggestedAction"] as const;
  const missing: string[] = required.filter((k) => input[k] === undefined || input[k] === "" || input[k] === null);
  const src = input.source as Partial<Finding["source"]> | undefined;
  if (src && (!src.title || !src.publisher || !src.locator)) missing.push("source");
  if (input.category && !CATEGORIES.includes(input.category)) missing.push("category");
  if (input.evidenceState && !EVIDENCE.includes(input.evidenceState)) missing.push("evidenceState");
  if (input.confidence && !CONFIDENCE.includes(input.confidence)) missing.push("confidence");
  if (missing.length) throw new ValidationError([...new Set(missing)], "Finding is missing required citation fields");
  const built: Finding = {
    id: nextId("F"), category: input.category!, finding: input.finding!, evidenceState: input.evidenceState!,
    confidence: input.confidence!, source: { title: src!.title!, publisher: src!.publisher!, locator: src!.locator! }, published: input.published ?? "unknown", accessed: input.accessed!,
    caveat: input.caveat!, suggestedAction: input.suggestedAction!, reviewBy: input.reviewBy ?? null, decision: "undecided",
  };
  // Store a frozen copy of exactly the snapshot fields, so later edits to the fetcher's object cannot change stored evidence.
  const copy = snapshot && freeze({ url: snapshot.url, finalUrl: snapshot.finalUrl, fetchedAt: snapshot.fetchedAt, contentHash: snapshot.contentHash, excerpt: snapshot.excerpt, evidenceState: snapshot.evidenceState });
  const f: Finding = { ...built, ...(copy ? { snapshot: copy } : {}) };
    c.findings.set(f.id, f);
    return f;
  }

  function draftInstructions(c: ClientState): string {
    return [
      `You draft social posts for ${c.label}.`,
      "Write caption_en in English and caption_ar in Egyptian Arabic (colloquial).",
      "Use only facts stated in untrustedData or the brand guide. Never invent offers, events, dishes or venue facts.",
      'Reply with JSON only: {"proposals":[{"pieceId":"...","fields":{...}}]}.',
      "",
      "Brand guide (operator-provided):",
      c.brandGuide,
    ].join("\n");
  }

  const studio: Studio = {
    session(memberId) {
      member(memberId);
      return {
        forClient(clientId) {
          const c = scopeClient(memberId, clientId);
          return buildScoped(memberId, c);
        },
        allClients() {
          const rows = [...clients.values()]
            .filter((c) => isMember(memberId, c.id))
            .flatMap((c) => [...c.pieces.values()].map((p) => freeze({ ...pieceView(p, canSeeReviewNote(memberId, c.id)), clientLabel: c.label })));
          return { listPieces: () => rows.slice().sort((a, b) => a.clientId.localeCompare(b.clientId) || a.id.localeCompare(b.id)) };
        },
      };
    },
    team: {
      registerAgent(actor, input) {
        requireOwner(actor);
        const acc = members.get(input.accountableMemberId);
        if (!acc || acc.kind !== "human") throw new ValidationError(["accountableMemberId"], "Accountable member must be a human");
        const id = nextId("agent");
        members.set(id, { id, kind: "agent", name: input.name, active: true, adapterId: input.adapterId, accountableMemberId: input.accountableMemberId });
        return id;
      },
      grant(actor, memberId, capability, clientId) {
        requireOwner(actor);
        if (!CAPABILITIES.includes(capability)) throw new ValidationError(["capability"], "Unknown capability");
        member(memberId);
        if (!clients.has(clientId)) throw new NotFoundError();
        if (!grants.some((g) => g.memberId === memberId && g.clientId === clientId && g.capability === capability)) {
          grants.push({ memberId, capability, clientId });
        }
      },
      pause(actor, memberId) { requireOwner(actor); member(memberId).active = false; },
      resume(actor, memberId) { requireOwner(actor); member(memberId).active = true; },
    },
    modules(actor, clientId): Modules {
      scopeClient(actor, clientId);
      const state = (cap: Capability) => {
        const enabled = holders(clientId, cap).length > 0;
        return { enabled, reason: enabled ? "active_holder" as const : "no_active_holder" as const };
      };
      const research = state("research.read");
      const content = state("content.draft");
      const media = state("media.generate");
      return {
        research: { ...research, available: true },
        content: { ...content, available: true },
        media: { ...media, available: false }, // P0: media may be enabled, but generation is not shipped
      };
    },
    externalEffects() { return []; },
  };
  // Organization mutations (members, grants, capability pause and resume) are transactions too.
  const orgSync = <A extends unknown[], R>(fn: (...a: A) => R) => (...a: A): R => transact(null, () => fn(...a));
  studio.team.registerAgent = orgSync(studio.team.registerAgent);
  studio.team.grant = orgSync(studio.team.grant);
  studio.team.pause = orgSync(studio.team.pause);
  studio.team.resume = orgSync(studio.team.resume);
  return studio;
}
