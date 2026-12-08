// P0 domain contracts. Types only at the boundary; behaviour lives in studio.ts and is specified by tests/.
export type ClientId = string;
export type MemberId = string;
export type Capability = "research.read" | "content.draft" | "media.generate"; // P0 cap: exactly these three
export type EvidenceState = "verified" | "operator-provided" | "conflicting" | "stale" | "unverified-unavailable";
export type Decision = "accepted" | "rejected" | "held" | "undecided";
export type PieceStatus = "draft" | "in_review" | "approved" | "changes_requested" | "blocked";
export type FieldName = "title" | "caption_en" | "caption_ar";
export interface Fields { title: string; caption_en: string; caption_ar?: string }

export interface Revision {
  readonly id: string; readonly pieceId: string; readonly clientId: ClientId; readonly number: number;
  readonly fields: Readonly<Fields>; readonly contentHash: string; readonly insightIds: readonly string[];
  readonly createdBy: MemberId; readonly createdAt: string; readonly arabicReviewed: boolean;
}
/** Internal owner request for changes on one exact revision. Never part of client-facing exports or client decisions. */
export interface ReviewRequest { readonly revisionId: string; readonly note: string; readonly requestedBy: MemberId; readonly requestedAt: string }
export interface Piece {
  readonly id: string; readonly clientId: ClientId; readonly date: string; readonly format: string;
  readonly status: PieceStatus; readonly latestRevisionId: string; readonly approvedRevisionId: string | null;
  readonly reopenedFields: readonly FieldName[]; readonly reviewRequest?: ReviewRequest;
}
export interface Finding {
  id: string; category: "market_trends" | "seasonal_events" | "competitor_observations" | "client_performance";
  finding: string; evidenceState: EvidenceState; confidence: "high" | "medium" | "low";
  source: { title: string; publisher: string; locator: string }; published: string; accessed: string;
  caveat: string; suggestedAction: string; reviewBy: string | null; decision: Decision;
  decidedBy?: MemberId; decidedAt?: string; decisionNote?: string;
  snapshot?: SourceSnapshot;
}
/** Excerpt of a fetched public page. Untrusted text: it is shown for review and never sent to a drafter. */
/** url is the URL the operator requested; finalUrl is where the page was read from after the single allowed redirect (equal when there was none). */
export interface SourceSnapshot { url: string; finalUrl: string; fetchedAt: string; contentHash: string; excerpt: string; evidenceState: "unverified-unavailable" }
export interface SourceFetcher { fetchSnapshot(url: string): Promise<SourceSnapshot> }
export interface Approval {
  readonly id: string; readonly clientId: ClientId; readonly pieceId: string; readonly revisionId: string;
  readonly contentHash: string; readonly approvedBy: MemberId; readonly approvedAt: string; readonly policyVersion: string;
}
export interface ClientDecision {
  readonly id: string; readonly approvalId: string; readonly channel: "whatsapp" | "email" | "call";
  readonly outcome: "approved" | "changes_requested" | "no_response"; readonly note: string; readonly evidence?: string;
  readonly fieldsRequested: readonly FieldName[]; readonly recordedBy: MemberId; readonly recordedAt: string;
}
export interface Comment { pieceId: string; field: FieldName; instruction: string }
export interface Proposal { id: string; pieceId: string; field: FieldName; before: string; after: string }
export interface ProposalSet { proposals: Proposal[]; conflicts: { pieceId: string; field: FieldName; commentIndexes: number[] }[] }
export interface ExportPack {
  manifest: { clientId: ClientId; weekStart: string; timezone: "Africa/Cairo"; packHash: string;
    revisions: { pieceId: string; revisionId: string; contentHash: string; status: "approved"; fields: Fields; insightIds: string[]; evidence: string[]; clientDecisionId?: string }[];
    skipped: { pieceId: string; reason: "not_approved" | "blocked" }[] };
  files: Record<string, string>;
}
export interface ModuleState { enabled: boolean; reason: "active_holder" | "no_active_holder"; available: boolean }
export interface Modules { research: ModuleState; content: ModuleState; media: ModuleState }

/** The text provider port. Implementations validate model output (adapters validateProposal) before returning. */
export interface TextRequest { instructions: string; untrustedData: string[]; targets: { pieceId: string; fields: (keyof Fields)[] }[]; insightIds: string[] }
export interface ProposalEntry { pieceId: string; fields: Partial<Fields> }
export interface TextProvider { generate(req: TextRequest): Promise<ProposalEntry[]> }
export interface Clock { now(): string }

/** role "owner" marks the explicitly authorized owner (human only). Any other seeded human is staff: scope comes from grants only. */
export interface SeedMember { id: MemberId; name: string; role?: "owner" }
export interface SeedPiece { id: string; date: string; format: string; status: PieceStatus; fields: Fields }
export interface SeedFinding extends Omit<Finding, "decision" | "decidedBy" | "decidedAt" | "decisionNote"> {}
/** allowlist is the client's own list of hostnames it may be fetched from. Empty by default: nothing is fetched until a domain is added. */
export interface SeedClient { id: ClientId; label: string; brandGuide: string; pieces: SeedPiece[]; findings: SeedFinding[]; allowlist?: string[] }
export interface SeedData { members: SeedMember[]; clients: SeedClient[] }
export interface StoredMember { id: MemberId; kind: "human" | "agent"; name: string; active: boolean; adapterId?: string; accountableMemberId?: MemberId }
export interface StoredGrant { memberId: MemberId; capability: Capability; clientId: ClientId }
export interface StoredPiece { id: string; clientId: ClientId; date: string; format: string; status: PieceStatus; latestRevisionId: string; approvedRevisionId: string | null; reopenedFields: FieldName[]; reviewRequest?: ReviewRequest }
export interface StoredClientData {
  def: { id: ClientId; label: string; brandGuide: string; allowlist: string[] };
  pieces: StoredPiece[]; revisions: Omit<Revision, "arabicReviewed">[]; findings: Finding[]; approvals: Approval[]; decisions: ClientDecision[]; arabicReviewed: string[];
}
/** owners: member IDs holding the explicit owner role. Optional so stores written before the role existed still load (they have no owner). */
export interface StoredOrg { members: StoredMember[]; grants: StoredGrant[]; counter: number; owners?: MemberId[] }
/** Persistence port. Reads and writes are scoped: loadClient and commit work on one client's rows at a time. commit is atomic. */
export interface StudioStore {
  isSeeded(): boolean;
  clientIds(): ClientId[];
  loadOrg(): StoredOrg;
  loadClient(clientId: ClientId): StoredClientData;
  commit(change: { org: StoredOrg; clients: StoredClientData[]; seeded?: boolean }): void;
  close(): void;
}
export interface StudioDeps { clock: Clock; providers: Record<string, TextProvider>; seed: SeedData; fetcher?: SourceFetcher; store?: StudioStore }

export interface ScopedStudio {
  readonly clientId: ClientId;
  listPieces(weekStart?: string): Piece[];
  getPiece(id: string): Piece;
  getRevision(id: string): Revision;
  saveRevision(pieceId: string, input: { baseRevisionId: string; fields: Partial<Fields>; insightIds?: string[] }): Revision;
  research: {
    listFindings(): Finding[];
    addFinding(input: Partial<Omit<Finding, "id" | "decision" | "snapshot">>): Finding;
    decide(findingId: string, decision: Exclude<Decision, "undecided">, note?: string): Finding;
    fetchSource(input: { url: string; category: Finding["category"]; finding: string; title?: string; caveat?: string }): Promise<Finding>;
  };
  claims: { validate(claim: { text: string; evidenceIds: string[] }): { ok: boolean; reason?: "evidence_not_verified" | "evidence_missing" } };
  content: {
    draftWeek(input: { weekStart: string }): Promise<Revision[]>;
    applyComments(comments: Comment[]): Promise<ProposalSet>;
    acceptProposal(proposalId: string): Revision;
  };
  arabic: { markReviewed(revisionId: string): Revision };
  review: {
    submit(pieceId: string, revisionId: string): Piece;
    requestChanges(pieceId: string, revisionId: string, note: string): Piece;
  };
  approvals: { approve(pieceId: string, revisionId: string): Approval; get(pieceId: string): Approval | null };
  clientDecisions: {
    record(input: { approvalId: string; channel: ClientDecision["channel"]; outcome: ClientDecision["outcome"]; note: string; evidence?: string; fieldsRequested?: FieldName[] }): ClientDecision;
    /** Decisions recorded against any approval of this piece, oldest first. Humans in the client's scope only. */
    list(pieceId: string): ClientDecision[];
  };
  exports: { build(weekStart: string): ExportPack };
}
export interface AllClientsView { listPieces(): (Piece & { clientLabel: string })[] }
export interface Studio {
  session(memberId: MemberId): { forClient(clientId: ClientId): ScopedStudio; allClients(): AllClientsView };
  team: {
    registerAgent(actor: MemberId, input: { name: string; adapterId: string; accountableMemberId: MemberId }): MemberId;
    grant(actor: MemberId, memberId: MemberId, capability: Capability, clientId: ClientId): void;
    pause(actor: MemberId, memberId: MemberId): void;
    resume(actor: MemberId, memberId: MemberId): void;
  };
  modules(actor: MemberId, clientId: ClientId): Modules;
  externalEffects(): readonly { kind: "publish" | "paid_request" | "client_message" | "account_connect"; at: string }[];
}
