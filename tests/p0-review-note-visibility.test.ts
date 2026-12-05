import { describe, it, expect } from "vitest";
import { createTestStudio } from "@studio/testing";
import { NotFoundError } from "@studio/core";

// STUDIO-P0-LODGE-WEEK-01, internal review note visibility (synthetic only). Spec: docs/specs/p0-spec.md section 2.
// The note is projected server-side: owner, and humans holding content.draft in that client, see it. Nobody else does.
const WEEK = "2027-01-04";
const NOTE = "Synthetic: tighten the greeting line.";
const EDITOR = "lodge-editor";
const READER = "lodge-reader";
const FRIENDS_EDITOR = "friends-editor";
const EDIT = "Synthetic edited line.";

function setup() {
  const ctx = createTestStudio({
    members: [
      { id: EDITOR, name: "Lodge editor (synthetic)" },
      { id: READER, name: "Lodge reader (synthetic)" },
      { id: FRIENDS_EDITOR, name: "Friends editor (synthetic)" },
    ],
  });
  const { studio, dorgham } = ctx;
  studio.team.grant(dorgham, EDITOR, "content.draft", "lodge");
  studio.team.grant(dorgham, READER, "research.read", "lodge");
  studio.team.grant(dorgham, FRIENDS_EDITOR, "content.draft", "friends");
  const agent = studio.team.registerAgent(dorgham, { name: "Lodge drafter (synthetic)", adapterId: "fake-text", accountableMemberId: dorgham });
  studio.team.grant(dorgham, agent, "content.draft", "lodge");
  return { ...ctx, agent };
}

/** Owner submits LDG-03's current revision and requests changes on it. Returns that revision id. */
function ownerRequestsChanges(studio: ReturnType<typeof setup>["studio"], owner: string): string {
  const s = studio.session(owner).forClient("lodge");
  const r0 = s.getPiece("LDG-03").latestRevisionId;
  s.review.submit("LDG-03", r0);
  s.review.requestChanges("LDG-03", r0, NOTE);
  return r0;
}

describe("internal review note: who can see it (server-side projection)", () => {
  it("the owner sees the note on getPiece, listPieces and the request-changes result", () => {
    const { studio, dorgham } = setup();
    const s = studio.session(dorgham).forClient("lodge");
    const r0 = s.getPiece("LDG-03").latestRevisionId;
    s.review.submit("LDG-03", r0);
    const result = s.review.requestChanges("LDG-03", r0, NOTE);
    expect(result.reviewRequest?.note).toBe(NOTE);
    expect(s.getPiece("LDG-03").reviewRequest?.note).toBe(NOTE);
    expect(s.listPieces().find((p) => p.id === "LDG-03")?.reviewRequest?.note).toBe(NOTE);
  });

  it("an in-scope human with content.draft sees the note", () => {
    const { studio, dorgham } = setup();
    ownerRequestsChanges(studio, dorgham);
    const e =studio.session(EDITOR).forClient("lodge");
    expect(e.getPiece("LDG-03").reviewRequest?.note).toBe(NOTE);
    expect(e.listPieces().find((p) => p.id === "LDG-03")?.reviewRequest?.note).toBe(NOTE);
  });

  it("an in-scope read-only human sees no note on any view, and cannot submit", () => {
    const { studio, dorgham } = setup();
    ownerRequestsChanges(studio, dorgham);
    const r = studio.session(READER).forClient("lodge");
    expect("reviewRequest" in r.getPiece("LDG-03")).toBe(false);
    expect("reviewRequest" in (r.listPieces().find((p) => p.id === "LDG-03") ?? {})).toBe(false);
    expect(() => r.review.submit("LDG-03", r.getPiece("LDG-03").latestRevisionId)).toThrow();
  });

  it("an agent with content.draft sees no note, including on its own submit result", () => {
    const { studio, dorgham, agent } = setup();
    ownerRequestsChanges(studio, dorgham);
    const a = studio.session(agent).forClient("lodge");
    expect("reviewRequest" in a.getPiece("LDG-03")).toBe(false);
    expect("reviewRequest" in (a.listPieces().find((p) => p.id === "LDG-03") ?? {})).toBe(false);
    const base = a.getPiece("LDG-03").latestRevisionId;
    a.saveRevision("LDG-03", { baseRevisionId: base, fields: { caption_en: EDIT } });
    const submitted = a.review.submit("LDG-03", a.getPiece("LDG-03").latestRevisionId);
    expect(submitted.status).toBe("in_review");
    expect("reviewRequest" in submitted).toBe(false);
  });

  it("a Friends editor cannot open Lodge, and the all-clients view shows no Lodge note to them", () => {
    const { studio, dorgham } = setup();
    ownerRequestsChanges(studio, dorgham);
    expect(() => studio.session(FRIENDS_EDITOR).forClient("lodge")).toThrow(NotFoundError);
    const rows = studio.session(FRIENDS_EDITOR).allClients().listPieces();
    expect(rows.some((p) => p.clientId === "lodge")).toBe(false);
    expect(rows.some((p) => "reviewRequest" in p)).toBe(false);
  });

  it("the all-clients view gives the owner the note on the Lodge row", () => {
    const { studio, dorgham } = setup();
    ownerRequestsChanges(studio, dorgham);
    const row = studio.session(dorgham).allClients().listPieces().find((p) => p.clientId === "lodge" && p.id === "LDG-03");
    expect(row?.reviewRequest?.note).toBe(NOTE);
  });

  it("pausing an editor hides the note from them at once; the owner keeps it", () => {
    const { studio, dorgham } = setup();
    ownerRequestsChanges(studio, dorgham);
    expect(studio.session(EDITOR).forClient("lodge").getPiece("LDG-03").reviewRequest?.note).toBe(NOTE);
    studio.team.pause(dorgham, EDITOR);
    expect("reviewRequest" in studio.session(EDITOR).forClient("lodge").getPiece("LDG-03")).toBe(false);
    expect(studio.session(dorgham).forClient("lodge").getPiece("LDG-03").reviewRequest?.note).toBe(NOTE);
  });
});

describe("internal review note: never in the export, and the HTML pack is unchanged by it", () => {
  it("the export JSON and index.html never carry the note, and the pack hash is the same before and after the request", () => {
    const { studio, dorgham } = setup();
    const s = studio.session(dorgham).forClient("lodge");
    const before = s.exports.build(WEEK);
    const r0 = s.getPiece("LDG-03").latestRevisionId;
    s.review.submit("LDG-03", r0);
    s.review.requestChanges("LDG-03", r0, NOTE);
    const after = s.exports.build(WEEK);
    expect(JSON.stringify(after)).not.toContain(NOTE);
    expect(after.files["index.html"]).not.toContain(NOTE);
    expect(after.manifest.packHash).toBe(before.manifest.packHash);
    expect(after.files["index.html"]).toBe(before.files["index.html"]);
  });
});
