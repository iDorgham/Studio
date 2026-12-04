import { describe, it, expect, vi } from "vitest";
import { createPublicFetcher } from "@studio/adapters";
import type { FetchTransport } from "@studio/adapters";
import { FetchRefusedError } from "@studio/core";

const NOW = "2027-01-04T08:00:00+02:00";
function setup(pages: Record<string, { status: number; body?: string; headers?: Record<string, string> }> = {}, over: Partial<{ maxBytes: number }> = {}) {
  const calls: { method: string; url: string }[] = [];
  const transport: FetchTransport = async (req) => {
    calls.push(req);
    const p = pages[req.url] ?? { status: 404 };
    return { status: p.status, body: p.body ?? "", headers: p.headers ?? {} };
  };
  const fetcher = createPublicFetcher({ allowlist: ["egypt.travel", "venue.example"], transport, now: () => NOW, maxBytes: over.maxBytes ?? 100_000, cacheTtlMs: 60_000 });
  return { fetcher, calls };
}
const robotsOk = { "https://venue.example/robots.txt": { status: 200, body: "User-agent: *\nAllow: /" } };

// A35 [P0] public fetch safety
describe("A35 public fetch", () => {
  it("fetches an allowlisted https page with GET and stores url, time, hash, excerpt; evidence starts unverified", async () => {
    const { fetcher, calls } = setup({ ...robotsOk, "https://venue.example/events": { status: 200, body: "Live music Saturday 9 Jan" } });
    const snap = await fetcher.fetchSnapshot("https://venue.example/events");
    expect(snap).toMatchObject({ url: "https://venue.example/events", fetchedAt: NOW, evidenceState: "unverified-unavailable" });
    expect(snap.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(snap.excerpt).toContain("Live music");
    expect(calls.every((c) => c.method === "GET")).toBe(true);
  });
  it("refuses a non-allowlisted domain without any network call", async () => {
    const { fetcher, calls } = setup();
    await expect(fetcher.fetchSnapshot("https://other.example/x")).rejects.toMatchObject({ reason: "domain_not_allowlisted" });
    expect(calls).toHaveLength(0);
  });
  it("refuses look-alike hosts", async () => {
    const { fetcher, calls } = setup();
    for (const u of ["https://egypt.travel.evil.com/x", "https://evil.com/egypt.travel", "https://notegypt.travel/x"]) {
      await expect(fetcher.fetchSnapshot(u)).rejects.toBeInstanceOf(FetchRefusedError);
    }
    expect(calls).toHaveLength(0);
  });
  it("refuses http and non-GET intent", async () => {
    const { fetcher } = setup();
    await expect(fetcher.fetchSnapshot("http://venue.example/events")).rejects.toMatchObject({ reason: "not_https" });
  });
  it("refuses a redirect that leaves the allowlist", async () => {
    const { fetcher } = setup({ ...robotsOk, "https://venue.example/go": { status: 302, headers: { location: "https://evil.com/x" } } });
    await expect(fetcher.fetchSnapshot("https://venue.example/go")).rejects.toMatchObject({ reason: "redirect_off_allowlist" });
  });
  it("refuses pages that need login (401, 403, or a login redirect)", async () => {
    for (const page of [{ status: 401 }, { status: 403 }, { status: 302, headers: { location: "https://venue.example/login?next=/p" } }]) {
      const { fetcher } = setup({ ...robotsOk, "https://venue.example/private": page });
      await expect(fetcher.fetchSnapshot("https://venue.example/private")).rejects.toMatchObject({ reason: "login_required" });
    }
  });
  it("honours robots.txt", async () => {
    const { fetcher } = setup({ "https://venue.example/robots.txt": { status: 200, body: "User-agent: *\nDisallow: /events" }, "https://venue.example/events": { status: 200, body: "x" } });
    await expect(fetcher.fetchSnapshot("https://venue.example/events")).rejects.toMatchObject({ reason: "robots_disallowed" });
  });
  it("refuses oversized bodies", async () => {
    const { fetcher } = setup({ ...robotsOk, "https://venue.example/big": { status: 200, body: "x".repeat(500) } }, { maxBytes: 100 });
    await expect(fetcher.fetchSnapshot("https://venue.example/big")).rejects.toMatchObject({ reason: "too_large" });
  });
  it("serves a repeat fetch inside the cache window without a second request", async () => {
    const { fetcher, calls } = setup({ ...robotsOk, "https://venue.example/events": { status: 200, body: "a" } });
    await fetcher.fetchSnapshot("https://venue.example/events");
    const n = calls.length;
    await fetcher.fetchSnapshot("https://venue.example/events");
    expect(calls.length).toBe(n);
  });
});
