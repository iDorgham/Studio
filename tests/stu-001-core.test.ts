import { describe, it, expect } from "vitest";
import { ForbiddenError, NotFoundError } from "@studio/core";
import { createTestStudio } from "@studio/testing";

// STU-001 core behaviour the browser walkthrough needs (docs/specs/p0-spec.md section 4a). Synthetic fixtures only.
const MIXED_AR = "The Lodge بيقولكم كل سنة وانتم طيبين";

function approvedLodge() {
  const ctx = createTestStudio();
  const lodge = ctx.studio.session(ctx.dorgham).forClient("lodge");
  const rev = lodge.saveRevision("LDG-03", { baseRevisionId: lodge.getPiece("LDG-03").latestRevisionId, fields: { caption_ar: MIXED_AR } });
  lodge.arabic.markReviewed(rev.id);
  const approval = lodge.approvals.approve("LDG-03", rev.id);
  return { ctx, lodge, approval };
}

describe("STU-001: client decision history", () => {
  it("lists the decisions recorded for a piece, oldest first, including after a newer revision", () => {
    const { lodge, approval } = approvedLodge();
    expect(lodge.clientDecisions.list("LDG-03")).toEqual([]);
    const first = lodge.clientDecisions.record({ approvalId: approval.id, channel: "whatsapp", outcome: "no_response", note: "Synthetic: no reply" });
    const second = lodge.clientDecisions.record({ approvalId: approval.id, channel: "whatsapp", outcome: "approved", note: "Synthetic client OK" });
    lodge.saveRevision("LDG-03", { baseRevisionId: approval.revisionId, fields: { caption_en: "Synthetic newer line." } });
    expect(lodge.clientDecisions.list("LDG-03").map((d) => d.id)).toEqual([first.id, second.id]);
    expect(lodge.clientDecisions.list("LDG-02")).toEqual([]);
  });

  it("a Lodge piece id is not found from Friends, and an agent is refused", () => {
    const { ctx } = approvedLodge();
    const friends = ctx.studio.session(ctx.dorgham).forClient("friends");
    expect(() => friends.clientDecisions.list("LDG-03")).toThrow(NotFoundError);
    const agent = ctx.studio.team.registerAgent(ctx.dorgham, { name: "Drafter", adapterId: "fake-text", accountableMemberId: ctx.dorgham });
    ctx.studio.team.grant(ctx.dorgham, agent, "content.draft", "lodge");
    expect(() => ctx.studio.session(agent).forClient("lodge").clientDecisions.list("LDG-03")).toThrow(ForbiddenError);
  });
});

describe("STU-001: export direction", () => {
  it("Arabic that starts with a Latin word keeps a right-to-left isolate; English keeps a left-to-right one", () => {
    const { lodge } = approvedLodge();
    const html = lodge.exports.build("2027-01-04").files["index.html"]!;
    expect(html).toContain(`<p lang="ar" dir="rtl"><bdi dir="rtl">${MIXED_AR}</bdi></p>`);
    expect(html).toMatch(/<p lang="en" dir="ltr"><bdi dir="ltr">/);
  });
});
