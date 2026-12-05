import { describe, it, expect } from "vitest";
import { createTestStudio } from "@studio/testing";
import { ConflictError, NotFoundError } from "@studio/core";

// P0 acceptance scenario, offline and synthetic. One week, The Lodge (synthetic label) from draft to export,
// with Friends Bar (synthetic label) used for separation checks only. The only mocked boundary is the text
// provider (fake-text), which returns fixed output. Everything else runs through the domain entrypoint (createStudio).
const WEEK = "2027-01-04";
const DRAFT_EN = "Synthetic draft line A for the week.";
const REVIEW_EN = "Synthetic reviewed line A, warmer.";

describe("P0 acceptance: The Lodge (synthetic) draft to export, with Friends Bar separation", () => {
  it("drafts, reviews one item, approves the exact revision, records the client decision, and exports only approved content", async () => {
    const ctx = createTestStudio();
    const { studio, dorgham, fakeText } = ctx;
    const drafter = studio.team.registerAgent(dorgham, { name: "synthetic-drafter", adapterId: "fake-text", accountableMemberId: dorgham });
    studio.team.grant(dorgham, drafter, "content.draft", "lodge");
    const lodge = studio.session(dorgham).forClient("lodge");
    lodge.research.decide("R-01", "accepted", "synthetic acceptance");

    // 1. Draft one synthetic week. Only draft-status pieces in the week are targeted, so LDG-02 and LDG-04 (blocked) are not.
    const sibling = lodge.getPiece("LDG-04").latestRevisionId;
    fakeText.nextOutput({ proposals: [{ pieceId: "LDG-03", fields: { caption_en: DRAFT_EN } }] });
    const drafted = await lodge.content.draftWeek({ weekStart: WEEK });
    expect(drafted.map((r) => r.pieceId)).toEqual(["LDG-03"]);
    expect(drafted[0]!.fields.caption_en).toBe(DRAFT_EN);
    expect(drafted[0]!.insightIds).toEqual(["R-01"]);
    expect(fakeText.requests[0]!.targets.map((t) => t.pieceId)).toEqual(["LDG-03"]);
    expect(lodge.getPiece("LDG-04").latestRevisionId).toBe(sibling); // blocked sibling untouched
    const draft = drafted[0]!;

    // 2. Review one item by a scoped comment. Preview first, then accept. The sibling field and the sibling piece stay the same.
    fakeText.nextOutput({ proposals: [{ pieceId: "LDG-03", fields: { caption_en: REVIEW_EN } }] });
    const set = await lodge.content.applyComments([{ pieceId: "LDG-03", field: "caption_en", instruction: "warmer" }]);
    expect(set.conflicts).toEqual([]);
    expect(set.proposals).toHaveLength(1);
    expect(lodge.getPiece("LDG-03").latestRevisionId).toBe(draft.id); // preview changes nothing
    const reviewed = lodge.content.acceptProposal(set.proposals[0]!.id);
    expect(reviewed.fields.caption_en).toBe(REVIEW_EN);
    expect(reviewed.fields.title).toBe(draft.fields.title);
    expect(reviewed.fields.caption_ar).toBe(draft.fields.caption_ar);
    expect(lodge.getPiece("LDG-04").latestRevisionId).toBe(sibling);

    // 3. Approval is tied to the exact revision. The superseded draft is refused; the reviewed revision is approved.
    expect(() => lodge.approvals.approve("LDG-03", draft.id)).toThrow(ConflictError);
    lodge.arabic.markReviewed(reviewed.id); // the revision carries Arabic text, so a human reviews it first (A32)
    const approval = lodge.approvals.approve("LDG-03", reviewed.id);
    expect(approval.revisionId).toBe(reviewed.id);
    expect(approval.contentHash).toBe(reviewed.contentHash);
    expect(lodge.approvals.get("LDG-03")?.revisionId).toBe(reviewed.id);

    // 4. Record the synthetic client decision locally.
    const decision = lodge.clientDecisions.record({ approvalId: approval.id, channel: "whatsapp", outcome: "approved", note: "Synthetic client OK", evidence: "synthetic-ref-001" });
    expect(decision.outcome).toBe("approved");

    // 5. Export through the documented exports.build entrypoint.
    const pack = lodge.exports.build(WEEK);
    expect(pack.manifest.clientId).toBe("lodge");
    expect(pack.manifest.timezone).toBe("Africa/Cairo");
    expect(pack.manifest.revisions.map((r) => r.pieceId)).toEqual(["LDG-03"]);
    const row = pack.manifest.revisions[0]!;
    expect(row.revisionId).toBe(reviewed.id);
    expect(row.contentHash).toBe(reviewed.contentHash);
    expect(row.fields).toEqual(reviewed.fields);
    expect(row.clientDecisionId).toBe(decision.id);
    expect(pack.manifest.skipped).toEqual([
      { pieceId: "LDG-02", reason: "blocked" },
      { pieceId: "LDG-04", reason: "blocked" },
    ]);
    const exported = JSON.stringify(pack.files);
    expect(exported).toContain(REVIEW_EN);
    expect(exported).toContain(reviewed.fields.caption_ar!);
    expect(exported).not.toContain(DRAFT_EN); // the superseded draft is not exported
    expect(lodge.exports.build(WEEK).manifest.packHash).toBe(pack.manifest.packHash); // deterministic
  });

  it("Friends Bar cannot list, read, or export Lodge content, and its own fixture stays distinct", async () => {
    const ctx = createTestStudio();
    const { studio, dorgham } = ctx;
    const drafter = studio.team.registerAgent(dorgham, { name: "synthetic-drafter", adapterId: "fake-text", accountableMemberId: dorgham });
    studio.team.grant(dorgham, drafter, "content.draft", "lodge");
    const lodge = studio.session(dorgham).forClient("lodge");
    const lodgeRevision = lodge.getPiece("LDG-03").latestRevisionId;
    ctx.fakeText.nextOutput({ proposals: [{ pieceId: "LDG-03", fields: { caption_en: DRAFT_EN } }] });
    await lodge.content.draftWeek({ weekStart: WEEK });
    const lodgeCaption = lodge.getPiece("LDG-03").latestRevisionId;

    const friends = studio.session(dorgham).forClient("friends");
    expect(friends.listPieces().every((p) => p.id.startsWith("FRD-") && p.clientId === "friends")).toBe(true);
    expect(() => friends.getPiece("LDG-03")).toThrow(NotFoundError);
    expect(() => friends.getRevision(lodgeCaption)).toThrow(NotFoundError);
    expect(() => friends.getRevision(lodgeRevision)).toThrow(NotFoundError);
    const friendsPack = JSON.stringify(friends.exports.build(WEEK));
    expect(friendsPack).not.toMatch(/LDG-|The Lodge|lodge/i);
    expect(friendsPack).not.toContain(DRAFT_EN);
    expect(friends.getRevision(friends.getPiece("FRD-03").latestRevisionId).fields.caption_en).not.toBe(lodge.getRevision(lodgeCaption).fields.caption_en);

    // A Friends-only drafter has no Lodge membership: the scope is refused, the same as a missing client.
    const friendsDrafter = studio.team.registerAgent(dorgham, { name: "friends-drafter", adapterId: "fake-text", accountableMemberId: dorgham });
    studio.team.grant(dorgham, friendsDrafter, "content.draft", "friends");
    const scoped = studio.session(friendsDrafter);
    expect(() => scoped.forClient("lodge")).toThrow(NotFoundError);
    expect(scoped.forClient("friends").listPieces()).toHaveLength(11);
    const scopedRows = scoped.allClients().listPieces();
    expect(scopedRows).toHaveLength(11);
    expect(scopedRows.every((r) => r.clientId === "friends" && r.clientLabel !== "")).toBe(true);
  });
});
