import { describe, it, expect } from "vitest";
import { createTestStudio } from "@studio/testing";
import { ValidationError, type SourceFetcher } from "@studio/core";

// Deterministic: a spy fetcher stands in for the network. Counts calls and keeps the objects it returned.
const PAGE = "https://venue.example/events";
const EXCERPT = "SECRET-EXCERPT-MARKER";
function spy() {
  const calls: string[] = [];
  const returned: { url: string; finalUrl: string; fetchedAt: string; contentHash: string; excerpt: string; evidenceState: "unverified-unavailable" }[] = [];
  const fetcher: SourceFetcher = {
    async fetchSnapshot(url: string) {
      calls.push(url);
      const s = { url, finalUrl: url, fetchedAt: "2027-01-04T08:00:00+02:00", contentHash: "a".repeat(64), excerpt: EXCERPT, evidenceState: "unverified-unavailable" as const };
      returned.push(s);
      return s;
    },
  };
  return { fetcher, calls, returned };
}
const base = { url: PAGE, category: "market_trends" as const, finding: "Venue lists live music" };

describe("fetchSource: optional title and caveat must be nonblank text, checked before any fetch", () => {
  it.each([
    ["empty title", { title: "" }],
    ["blank title", { title: "   " }],
    ["null title", { title: null }],
    ["numeric title", { title: 5 }],
    ["empty caveat", { caveat: "" }],
    ["blank caveat", { caveat: "\t" }],
    ["null caveat", { caveat: null }],
    ["empty url", { url: "" }],
    ["blank finding", { finding: "  " }],
    ["unknown category", { category: "gossip" }],
  ])("%s is refused and no fetch is attempted", async (_name, override) => {
    const sp = spy();
    const s = createTestStudio({ fetcher: sp.fetcher }).studio.session("dorgham").forClient("lodge");
    const before = s.research.listFindings().length;
    await expect(s.research.fetchSource({ ...base, ...override } as never)).rejects.toBeInstanceOf(ValidationError);
    expect(sp.calls).toHaveLength(0);
    expect(s.research.listFindings()).toHaveLength(before);
  });

  it("omitted title and caveat use the defaults and do fetch", async () => {
    const sp = spy();
    const s = createTestStudio({ fetcher: sp.fetcher }).studio.session("dorgham").forClient("lodge");
    const f = await s.research.fetchSource(base);
    expect(sp.calls).toEqual([PAGE]);
    expect(f.caveat).toMatch(/untrusted/);
  });

  it("provided nonblank title and caveat are used", async () => {
    const sp = spy();
    const s = createTestStudio({ fetcher: sp.fetcher }).studio.session("dorgham").forClient("lodge");
    const f = await s.research.fetchSource({ ...base, title: "Venue events page", caveat: "Checked by hand" });
    expect(f.source.title).toBe("Venue events page");
    expect(f.caveat).toBe("Checked by hand");
  });
});

describe("snapshot evidence is stored immutably and cannot be forged or upgraded", () => {
  it("changing the fetcher's own returned object later does not change stored evidence or its hash", async () => {
    const sp = spy();
    const s = createTestStudio({ fetcher: sp.fetcher }).studio.session("dorgham").forClient("lodge");
    const f = await s.research.fetchSource(base);
    const originalHash = f.snapshot!.contentHash;
    const source = sp.returned[0] as { contentHash: string; excerpt: string };
    source.contentHash = "tampered";
    source.excerpt = "tampered";
    const stored = s.research.listFindings().find((x) => x.id === f.id)!;
    expect(stored.snapshot!.contentHash).toBe(originalHash);
    expect(stored.snapshot!.excerpt).toBe(EXCERPT);
  });

  it("a caller cannot edit the snapshot on a returned finding", async () => {
    const sp = spy();
    const s = createTestStudio({ fetcher: sp.fetcher }).studio.session("dorgham").forClient("lodge");
    const f = await s.research.fetchSource(base);
    expect(() => { (f.snapshot as { contentHash: string }).contentHash = "x"; }).toThrow(TypeError);
  });

  it("the claim gate still refuses a snapshot finding", async () => {
    const sp = spy();
    const s = createTestStudio({ fetcher: sp.fetcher }).studio.session("dorgham").forClient("lodge");
    const f = await s.research.fetchSource(base);
    s.research.decide(f.id, "accepted", "operator accepts");
    expect(s.claims.validate({ text: "claim", evidenceIds: [f.id] })).toEqual({ ok: false, reason: "evidence_not_verified" });
  });

  it("addFinding ignores a snapshot key, typed or untyped, and never fetches", () => {
    const sp = spy();
    const s = createTestStudio({ fetcher: sp.fetcher }).studio.session("dorgham").forClient("lodge");
    const f = s.research.addFinding({
      category: "market_trends", finding: "x", evidenceState: "verified", confidence: "high",
      source: { title: "t", publisher: "p", locator: "l" }, accessed: "2027-01-04", caveat: "c", suggestedAction: "a",
      snapshot: { url: PAGE, fetchedAt: "x", contentHash: "y", excerpt: "z", evidenceState: "unverified-unavailable" },
    } as never);
    expect(f.snapshot).toBeUndefined();
    expect(sp.calls).toHaveLength(0);
  });
});

describe("fetched excerpts never reach the drafter", () => {
  it("accepted finding text reaches the drafter; the excerpt does not", async () => {
    const sp = spy();
    const ctx = createTestStudio({ fetcher: sp.fetcher });
    const agent = ctx.studio.team.registerAgent(ctx.dorgham, { name: "a", adapterId: "fake-text", accountableMemberId: ctx.dorgham });
    ctx.studio.team.grant(ctx.dorgham, agent, "content.draft", "lodge");
    const s = ctx.studio.session(ctx.dorgham).forClient("lodge");
    const f = await s.research.fetchSource(base);
    s.research.decide(f.id, "accepted");
    ctx.fakeText.nextOutput({ proposals: [] });
    await s.content.draftWeek({ weekStart: "2027-01-04" });
    const sent = JSON.stringify(ctx.fakeText.requests);
    expect(sent).toContain("Venue lists live music");
    expect(sent).not.toContain(EXCERPT);
  });
});

describe("per-client allowlist, checked before any request", () => {
  it("Friends Bar, with no allowlisted domain, refuses a fetch and makes no request", async () => {
    const sp = spy();
    const s = createTestStudio({ fetcher: sp.fetcher }).studio.session("dorgham").forClient("friends");
    await expect(s.research.fetchSource(base)).rejects.toMatchObject({ reason: "domain_not_allowlisted" });
    expect(sp.calls).toHaveLength(0);
  });

  it("The Lodge refuses a host outside its own allowlist and makes no request", async () => {
    const sp = spy();
    const s = createTestStudio({ fetcher: sp.fetcher }).studio.session("dorgham").forClient("lodge");
    await expect(s.research.fetchSource({ ...base, url: "https://other.example/x" })).rejects.toMatchObject({ reason: "domain_not_allowlisted" });
    expect(sp.calls).toHaveLength(0);
  });

  it("The Lodge allows its own host and its subdomains, but not a look-alike", async () => {
    const sp = spy();
    const s = createTestStudio({ fetcher: sp.fetcher }).studio.session("dorgham").forClient("lodge");
    await s.research.fetchSource({ ...base, url: "https://news.venue.example/x" });
    await expect(s.research.fetchSource({ ...base, url: "https://venue.example.evil.test/x" })).rejects.toMatchObject({ reason: "domain_not_allowlisted" });
    expect(sp.calls).toEqual(["https://news.venue.example/x"]);
  });
});

describe("snapshot provenance: requested URL and final destination", () => {
  it("the stored snapshot keeps the requested URL and the destination it was read from", async () => {
    const fetcher: SourceFetcher = {
      async fetchSnapshot(url: string) {
        return { url, finalUrl: "https://venue.example/events-ok", fetchedAt: "2027-01-04T08:00:00+02:00", contentHash: "b".repeat(64), excerpt: "ok", evidenceState: "unverified-unavailable" as const };
      },
    };
    const s = createTestStudio({ fetcher }).studio.session("dorgham").forClient("lodge");
    const f = await s.research.fetchSource(base);
    expect(f.snapshot!.url).toBe(PAGE);
    expect(f.snapshot!.finalUrl).toBe("https://venue.example/events-ok");
    expect(f.source.locator).toBe(PAGE);
  });
});
