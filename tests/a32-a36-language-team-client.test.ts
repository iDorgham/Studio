import { describe, it, expect } from "vitest";
import { createTestStudio } from "@studio/testing";
import type { TestContext } from "@studio/testing";
import { CapabilityMissingError, ConflictError, ForbiddenError, NotInReleaseError, ValidationError, renderExportHtml } from "@studio/core";

const AR = "عيد ميلاد مجيد لكل اللي بيحتفل، كل سنة وانتم طيبين.";
const agent = (ctx: TestContext, caps: ("content.draft" | "research.read" | "media.generate")[], client = "lodge") => {
  const a = ctx.studio.team.registerAgent(ctx.dorgham, { name: "agent-" + caps.join("+"), adapterId: "fake-text", accountableMemberId: ctx.dorgham });
  for (const c of caps) ctx.studio.team.grant(ctx.dorgham, a, c, client);
  return a;
};

// A32 [P0] bilingual workflow (data and export level; layout and keyboard are in e2e/)
describe("A32 bilingual", () => {
  it("round-trips Arabic text byte-for-byte with an explicit language per field", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r1 = s.getRevision(s.getPiece("LDG-03").latestRevisionId);
    const r2 = s.saveRevision("LDG-03", { baseRevisionId: r1.id, fields: { caption_ar: AR } });
    expect(s.getRevision(r2.id).fields.caption_ar).toBe(AR);
  });
  it("export HTML marks Arabic as rtl/ar and keeps English ltr/en, with mixed text isolated", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r0 = s.getPiece("LDG-03").latestRevisionId;
    s.arabic.markReviewed(r0); // Arabic text present: human review of this exact revision before approval (A32)
    s.approvals.approve("LDG-03", r0);
    const html = renderExportHtml(s.exports.build("2027-01-04"));
    expect(html).toMatch(/<[^>]+dir="rtl"[^>]*lang="ar"|<[^>]+lang="ar"[^>]*dir="rtl"/);
    expect(html).toMatch(/lang="en"/);
    expect(html).toMatch(/<bdi>/); // mixed-script inline text is isolated
  });
  it("export parity: every approved EN and AR field appears exactly in the pack files", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r = s.getRevision(s.getPiece("LDG-03").latestRevisionId);
    s.arabic.markReviewed(r.id);
    s.approvals.approve("LDG-03", r.id);
    const pack = s.exports.build("2027-01-04");
    const text = Object.values(pack.files).join("\n");
    expect(text).toContain(r.fields.caption_en);
    expect(text).toContain(r.fields.caption_ar!);
  });
});

// A36 [P0] Egyptian voice and Arabic review
describe("A36 Arabic review", () => {
  it("only a human can mark Arabic reviewed; an agent cannot", () => {
    const ctx = createTestStudio();
    const a = agent(ctx, ["content.draft"]);
    const rev = ctx.studio.session(ctx.dorgham).forClient("lodge").getPiece("LDG-03").latestRevisionId;
    expect(() => ctx.studio.session(a).forClient("lodge").arabic.markReviewed(rev)).toThrow(ForbiddenError);
    expect(ctx.studio.session(ctx.dorgham).forClient("lodge").arabic.markReviewed(rev).arabicReviewed).toBe(true);
  });
  it("editing the Arabic caption clears the reviewed flag on the new revision", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r1 = s.arabic.markReviewed(s.getPiece("LDG-03").latestRevisionId);
    const r2 = s.saveRevision("LDG-03", { baseRevisionId: r1.id, fields: { caption_ar: AR + " ♥" } });
    expect(r2.arabicReviewed).toBe(false);
  });
});

// A33 [P0] capability gating
describe("A33 capability-gated modules", () => {
  it("with no content.draft holder: Content is off, drafting is refused, manual editing still works", async () => {
    const ctx = createTestStudio();
    expect(ctx.studio.modules(ctx.dorgham, "lodge").content).toMatchObject({ enabled: false, reason: "no_active_holder" });
    const s = ctx.studio.session(ctx.dorgham).forClient("lodge");
    await expect(s.content.draftWeek({ weekStart: "2027-01-04" })).rejects.toBeInstanceOf(CapabilityMissingError);
    const r = s.getRevision(s.getPiece("LDG-03").latestRevisionId);
    expect(() => s.saveRevision("LDG-03", { baseRevisionId: r.id, fields: { caption_en: "manual" } })).not.toThrow();
  });
  it("a holder enables the module for that client only", () => {
    const ctx = createTestStudio(); agent(ctx, ["content.draft"], "lodge");
    expect(ctx.studio.modules(ctx.dorgham, "lodge").content).toMatchObject({ enabled: true, reason: "active_holder" });
    expect(ctx.studio.modules(ctx.dorgham, "friends").content.enabled).toBe(false);
  });
  it("pausing the only holder disables the module immediately; resuming restores it", () => {
    const ctx = createTestStudio(); const a = agent(ctx, ["content.draft"]);
    ctx.studio.team.pause(ctx.dorgham, a);
    expect(ctx.studio.modules(ctx.dorgham, "lodge").content.enabled).toBe(false);
    ctx.studio.team.resume(ctx.dorgham, a);
    expect(ctx.studio.modules(ctx.dorgham, "lodge").content.enabled).toBe(true);
  });
  it("media follows the same rule, but generation is not shipped in P0", async () => {
    const ctx = createTestStudio();
    expect(ctx.studio.modules(ctx.dorgham, "lodge").media.enabled).toBe(false);
    agent(ctx, ["media.generate"]);
    const m = ctx.studio.modules(ctx.dorgham, "lodge").media;
    expect(m).toMatchObject({ enabled: true, available: false });
  });
  it("an agent cannot grant capabilities, including to itself", () => {
    const ctx = createTestStudio(); const a = agent(ctx, ["content.draft"]);
    expect(() => ctx.studio.team.grant(a, a, "media.generate", "lodge")).toThrow(ForbiddenError);
  });
  it("unknown capabilities are rejected (P0 keeps exactly three)", () => {
    const ctx = createTestStudio(); const a = agent(ctx, []);
    expect(() => ctx.studio.team.grant(ctx.dorgham, a, "admin.everything" as never, "lodge")).toThrow(ValidationError);
  });
});

// A34 [P0] client decision
describe("A34 client decision", () => {
  const approved = () => {
    const ctx = createTestStudio();
    const s = ctx.studio.session(ctx.dorgham).forClient("lodge");
    const r0 = s.getPiece("LDG-03").latestRevisionId;
    s.arabic.markReviewed(r0); // Arabic text present: human review before approval (A32)
    const approval = s.approvals.approve("LDG-03", r0);
    return { ctx, s, approval };
  };
  it("cannot be recorded before editorial approval", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    expect(() => s.clientDecisions.record({ approvalId: "none", channel: "whatsapp", outcome: "approved", note: "x" })).toThrow();
  });
  it("records channel, note and evidence for a WhatsApp approval and exposes it in the export", () => {
    const { s, approval } = approved();
    const d = s.clientDecisions.record({ approvalId: approval.id, channel: "whatsapp", outcome: "approved", note: "Owner said OK at 18:40", evidence: "screenshot-001.png" });
    expect(d).toMatchObject({ channel: "whatsapp", outcome: "approved", evidence: "screenshot-001.png" });
    expect(s.exports.build("2027-01-04").manifest.revisions[0]!.clientDecisionId).toBe(d.id);
  });
  it("changes_requested reopens only the named fields", () => {
    const { s, approval } = approved();
    s.clientDecisions.record({ approvalId: approval.id, channel: "call", outcome: "changes_requested", note: "shorten", fieldsRequested: ["caption_en"] });
    const p = s.getPiece("LDG-03");
    expect(p.status).toBe("changes_requested");
    expect(p.reopenedFields).toEqual(["caption_en"]);
    const r = s.getRevision(p.latestRevisionId);
    expect(() => s.saveRevision("LDG-03", { baseRevisionId: r.id, fields: { caption_ar: "x" } })).toThrow(ValidationError);
    expect(() => s.saveRevision("LDG-03", { baseRevisionId: r.id, fields: { caption_en: "shorter" } })).not.toThrow();
  });
  it("a decision on a superseded approval is refused with a conflict and changes no piece, approval or export", () => {
    const { s, approval } = approved();
    s.saveRevision("LDG-03", { baseRevisionId: approval.revisionId, fields: { caption_en: "changed after approval" } });
    const pieceBefore = s.getPiece("LDG-03");
    const approvalBefore = s.approvals.get("LDG-03");
    const exportBefore = s.exports.build("2027-01-04").manifest;
    expect(() => s.clientDecisions.record({ approvalId: approval.id, channel: "call", outcome: "changes_requested", note: "shorten", fieldsRequested: ["caption_en"] })).toThrow(ConflictError);
    expect(() => s.clientDecisions.record({ approvalId: approval.id, channel: "whatsapp", outcome: "approved", note: "ok" })).toThrow(ConflictError);
    expect(s.getPiece("LDG-03")).toEqual(pieceBefore);
    expect(s.approvals.get("LDG-03")).toEqual(approvalBefore);
    expect(s.exports.build("2027-01-04").manifest).toEqual(exportBefore);
  });
  it("an agent cannot record a client decision", () => {
    const { ctx, approval } = approved();
    const a = agent(ctx, ["content.draft"]);
    expect(() => ctx.studio.session(a).forClient("lodge").clientDecisions.record({ approvalId: approval.id, channel: "email", outcome: "approved", note: "x" })).toThrow(ForbiddenError);
  });
});
