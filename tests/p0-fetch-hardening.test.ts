import { describe, it, expect } from "vitest";
import { buildFetcher, createNodeTransport, createPublicFetcher, type FetchTransport } from "@studio/adapters";
import { FetchRefusedError } from "@studio/core";

// Deterministic: every network call goes through a mocked transport or an injected fetch. No sockets, no live hosts.
const NOW = "2027-01-04T08:00:00+02:00";
const PAGE = "https://venue.example/events";

type Canned = { status: number; body?: string; headers?: Record<string, string> };
function mockTransport(robots: Canned | null, page: Canned = { status: 200, body: "ok" }) {
  const calls: { method: string; url: string }[] = [];
  const transport: FetchTransport = async (req) => {
    calls.push(req);
    if (req.url.endsWith("/robots.txt")) {
      if (!robots) return { status: 404, body: "", headers: {} };
      return { status: robots.status, body: robots.body ?? "", headers: robots.headers ?? {} };
    }
    return { status: page.status, body: page.body ?? "", headers: page.headers ?? {} };
  };
  return { transport, calls };
}
function fetcherFor(robots: Canned | null, allowlist = ["venue.example"]) {
  const m = mockTransport(robots);
  const fetcher = createPublicFetcher({ allowlist, transport: m.transport, now: () => NOW, maxBytes: 100_000, cacheTtlMs: 0 });
  return { fetcher, calls: m.calls };
}
const reasonOf = (p: Promise<unknown>) =>
  p.then(() => "allowed", (e) => (e instanceof FetchRefusedError ? e.reason : `other:${String(e)}`));

describe("robots.txt: product token, group selection, conservative ambiguity", () => {
  it("a group naming StudioP0 blocks a path the wildcard group allows", async () => {
    const { fetcher } = fetcherFor({ status: 200, body: "User-agent: *\nAllow: /\n\nUser-agent: StudioP0\nDisallow: /events" });
    expect(await reasonOf(fetcher.fetchSnapshot(PAGE))).toBe("robots_disallowed");
  });

  it("the product token matches case-insensitively", async () => {
    const { fetcher } = fetcherFor({ status: 200, body: "User-agent: studiop0\nDisallow: /events" });
    expect(await reasonOf(fetcher.fetchSnapshot(PAGE))).toBe("robots_disallowed");
  });

  it("a specific group overrides the wildcard group", async () => {
    const { fetcher } = fetcherFor({ status: 200, body: "User-agent: *\nDisallow: /\n\nUser-agent: StudioP0\nAllow: /events" });
    expect(await reasonOf(fetcher.fetchSnapshot(PAGE))).toBe("allowed");
  });

  it("falls back to the wildcard group when no group names StudioP0", async () => {
    const { fetcher } = fetcherFor({ status: 200, body: "User-agent: otherbot\nDisallow: /\n\nUser-agent: *\nDisallow: /events" });
    expect(await reasonOf(fetcher.fetchSnapshot(PAGE))).toBe("robots_disallowed");
  });

  it("a rule for another agent alone does not restrict us", async () => {
    const { fetcher } = fetcherFor({ status: 200, body: "User-agent: otherbot\nDisallow: /" });
    expect(await reasonOf(fetcher.fetchSnapshot(PAGE))).toBe("allowed");
  });

  it("consecutive user-agent lines form one group", async () => {
    const { fetcher } = fetcherFor({ status: 200, body: "User-agent: otherbot\nUser-agent: StudioP0\nDisallow: /events" });
    expect(await reasonOf(fetcher.fetchSnapshot(PAGE))).toBe("robots_disallowed");
  });

  it("on a tie between allow and disallow, disallow wins", async () => {
    const { fetcher } = fetcherFor({ status: 200, body: "User-agent: StudioP0\nAllow: /events\nDisallow: /events" });
    expect(await reasonOf(fetcher.fetchSnapshot(PAGE))).toBe("robots_disallowed");
  });

  it("a disallow pattern with * blocks its literal prefix", async () => {
    const { fetcher } = fetcherFor({ status: 200, body: "User-agent: *\nDisallow: /ev*" });
    expect(await reasonOf(fetcher.fetchSnapshot(PAGE))).toBe("robots_disallowed");
  });

  it("an allow pattern with * is ignored, so the broader disallow still applies", async () => {
    const { fetcher } = fetcherFor({ status: 200, body: "User-agent: *\nDisallow: /\nAllow: /ev*" });
    expect(await reasonOf(fetcher.fetchSnapshot(PAGE))).toBe("robots_disallowed");
  });

  it("no robots.txt (404) allows the fetch", async () => {
    const { fetcher } = fetcherFor(null);
    expect(await reasonOf(fetcher.fetchSnapshot(PAGE))).toBe("allowed");
  });

  it("a robots.txt server error refuses the fetch rather than bypassing robots", async () => {
    const { fetcher, calls } = fetcherFor({ status: 503 });
    expect(await reasonOf(fetcher.fetchSnapshot(PAGE))).toBe("robots_disallowed");
    expect(calls.some((c) => c.url === PAGE)).toBe(false);
  });
});

describe("allowlist hostnames are case-normalized before validation", () => {
  const now = () => NOW;
  const build = (allowlist: string[]) => {
    const m = mockTransport(null);
    return { fetcher: buildFetcher({ allowlist, maxBytes: 100_000, cacheTtlMs: 0, now, transport: m.transport }), calls: m.calls };
  };

  it("an uppercase configured host allows the same host", async () => {
    const { fetcher } = build(["Venue.Example"]);
    expect(await reasonOf(fetcher.fetchSnapshot("https://venue.example/events"))).toBe("allowed");
  });

  it("an uppercase host in the URL also matches", async () => {
    const { fetcher } = build(["venue.example"]);
    expect(await reasonOf(fetcher.fetchSnapshot("https://VENUE.example/events"))).toBe("allowed");
  });

  it("another host is still refused without any request", async () => {
    const { fetcher, calls } = build(["Venue.Example"]);
    expect(await reasonOf(fetcher.fetchSnapshot("https://other.example/events"))).toBe("domain_not_allowlisted");
    expect(calls).toHaveLength(0);
  });

  it("look-alike hosts are still refused", async () => {
    const { fetcher, calls } = build(["Venue.Example"]);
    expect(await reasonOf(fetcher.fetchSnapshot("https://notvenue.example/events"))).toBe("domain_not_allowlisted");
    expect(await reasonOf(fetcher.fetchSnapshot("https://venue.example.evil.test/events"))).toBe("domain_not_allowlisted");
    expect(calls).toHaveLength(0);
  });

  it("URL-form and empty allowlist entries are still rejected", () => {
    const m = mockTransport(null);
    expect(() => buildFetcher({ allowlist: ["https://Venue.Example"], maxBytes: 10, cacheTtlMs: 0, now, transport: m.transport })).toThrow();
    expect(() => buildFetcher({ allowlist: [], maxBytes: 10, cacheTtlMs: 0, now, transport: m.transport })).toThrow();
  });
});

// Injected fetch: a real Response with a real ReadableStream, no network.
function fakeFetch(opts: { status?: number; headers?: Record<string, string>; chunks: Uint8Array[] }) {
  const state = { cancelled: 0, calls: [] as { url: string; init: RequestInit }[] };
  const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
    state.calls.push({ url: String(url), init: init ?? {} });
    let i = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (i < opts.chunks.length) controller.enqueue(opts.chunks[i++]!);
        else controller.close();
      },
      cancel() { state.cancelled++; },
    });
    return new Response(body, { status: opts.status ?? 200, headers: opts.headers });
  }) as unknown as typeof fetch;
  return { fetchImpl, state };
}
const bytes = (n: number) => new Uint8Array(n).fill(97);
const GET = { method: "GET", url: "https://venue.example/events" };

describe("bounded GET transport", () => {
  it("a body exactly at the budget is returned in full", async () => {
    const { fetchImpl } = fakeFetch({ chunks: [bytes(6), bytes(4)] });
    const r = await createNodeTransport({ maxBytes: 10, fetchImpl })(GET);
    expect(r.body).toHaveLength(10);
    expect(r.status).toBe(200);
  });

  it("one byte over the budget is refused, the stream is cancelled, and no partial body is returned", async () => {
    // Endless source, so the overflow happens while the stream is still open and cancel() must reach it.
    const endless = (async (_url: string | URL, init?: RequestInit) => {
      void init;
      const state = endlessState;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) { controller.enqueue(bytes(6)); },
        cancel() { state.cancelled++; },
      });
      return new Response(body, { status: 200 });
    }) as unknown as typeof fetch;
    const endlessState = { cancelled: 0 };
    await expect(createNodeTransport({ maxBytes: 10, fetchImpl: endless })(GET)).rejects.toMatchObject({ reason: "too_large" });
    expect(endlessState.cancelled).toBe(1);
  });

  it("a finite body over the budget is also refused", async () => {
    const { fetchImpl } = fakeFetch({ chunks: [bytes(6), bytes(5)] });
    await expect(createNodeTransport({ maxBytes: 10, fetchImpl })(GET)).rejects.toMatchObject({ reason: "too_large" });
  });

  it("a single chunk over the budget is refused", async () => {
    const { fetchImpl } = fakeFetch({ chunks: [bytes(11)] });
    await expect(createNodeTransport({ maxBytes: 10, fetchImpl })(GET)).rejects.toBeInstanceOf(FetchRefusedError);
  });

  it("a declared content-length over the budget is refused and the body is cancelled", async () => {
    const { fetchImpl, state } = fakeFetch({ headers: { "content-length": "11" }, chunks: [bytes(11)] });
    await expect(createNodeTransport({ maxBytes: 10, fetchImpl })(GET)).rejects.toMatchObject({ reason: "too_large" });
    expect(state.cancelled).toBe(1);
  });

  it("requests are GET, do not follow redirects, identify as StudioP0, and carry a timeout signal", async () => {
    const { fetchImpl, state } = fakeFetch({ chunks: [bytes(1)] });
    await createNodeTransport({ maxBytes: 10, fetchImpl })(GET);
    const init = state.calls[0]!.init;
    expect(init.method).toBe("GET");
    expect(init.redirect).toBe("manual");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect((init.headers as Record<string, string>)["user-agent"]).toBe("StudioP0/0.1");
  });

  it("a redirect response with no body returns its status and location without reading", async () => {
    const { fetchImpl } = fakeFetch({ status: 302, headers: { location: "https://venue.example/elsewhere" }, chunks: [] });
    const r = await createNodeTransport({ maxBytes: 10, fetchImpl })(GET);
    expect(r.status).toBe(302);
    expect(r.headers["location"]).toBe("https://venue.example/elsewhere");
  });

  it("the timeout still aborts a stalled body", async () => {
    const stalled = (async (_url: string | URL, init?: RequestInit) => {
      const signal = init!.signal as AbortSignal;
      const body = new ReadableStream<Uint8Array>({
        start(controller) { signal.addEventListener("abort", () => controller.error(signal.reason)); },
      });
      return new Response(body, { status: 200 });
    }) as unknown as typeof fetch;
    await expect(createNodeTransport({ maxBytes: 100, timeoutMs: 20, fetchImpl: stalled })(GET)).rejects.toBeDefined();
  });
});

// Redirect destinations: the destination origin's own robots policy is read and applied before its page is requested.
// Offline: a routing mock transport only. Hosts are fictional (.example). Policy reads are the /robots.txt calls.
function routedTransport(routes: Record<string, Canned>) {
  const calls: { method: string; url: string }[] = [];
  const transport: FetchTransport = async (req) => {
    calls.push(req);
    const r = routes[req.url] ?? { status: 404 };
    return { status: r.status, body: r.body ?? "", headers: r.headers ?? {} };
  };
  return { transport, calls };
}
const isPolicyRead = (url: string) => url.endsWith("/robots.txt");
const pageCalls = (calls: { url: string }[], url: string) => calls.filter((c) => c.url === url).length;

describe("redirect destination robots policy", () => {
  const VENUE_ROUTES: Record<string, Canned> = {
    "https://venue.example/robots.txt": { status: 200, body: "User-agent: *\nAllow: /\nDisallow: /events-blocked" },
    "https://venue.example/go": { status: 302, headers: { location: "https://venue.example/events-ok" } },
    "https://venue.example/go-blocked": { status: 302, headers: { location: "https://venue.example/events-blocked" } },
    "https://venue.example/events-ok": { status: 200, body: "ok-venue" },
    "https://venue.example/events-blocked": { status: 200, body: "blocked-venue" },
    "https://venue.example/go-partner": { status: 302, headers: { location: "https://partner.example/private" } },
    "https://venue.example/go-partner-ok": { status: 302, headers: { location: "https://partner.example/news" } },
    "https://partner.example/robots.txt": { status: 200, body: "User-agent: *\nAllow: /\nDisallow: /private" },
    "https://partner.example/private": { status: 200, body: "partner-private" },
    "https://partner.example/news": { status: 200, body: "partner-news" },
  };
  const make = (routes: Record<string, Canned>) => {
    const t = routedTransport(routes);
    return { ...t, fetcher: createPublicFetcher({ allowlist: ["venue.example", "partner.example", "relay.example"], transport: t.transport, now: () => NOW, maxBytes: 100_000, cacheTtlMs: 60_000 }) };
  };

  it("a same-origin destination that the policy permits is fetched", async () => {
    const { fetcher, calls } = make(VENUE_ROUTES);
    const snap = await fetcher.fetchSnapshot("https://venue.example/go");
    expect(snap.excerpt).toBe("ok-venue");
    expect(pageCalls(calls, "https://venue.example/events-ok")).toBe(1);
  });

  it("a same-origin destination that the policy blocks is never requested", async () => {
    const { fetcher, calls } = make(VENUE_ROUTES);
    await expect(fetcher.fetchSnapshot("https://venue.example/go-blocked")).rejects.toMatchObject({ reason: "robots_disallowed" });
    expect(pageCalls(calls, "https://venue.example/events-blocked")).toBe(0);
  });

  it("a cross-origin destination consults its own policy and is refused when that policy denies it", async () => {
    const { fetcher, calls } = make(VENUE_ROUTES);
    await expect(fetcher.fetchSnapshot("https://venue.example/go-partner")).rejects.toMatchObject({ reason: "robots_disallowed" });
    expect(calls.some((c) => c.url === "https://partner.example/robots.txt")).toBe(true);
    expect(pageCalls(calls, "https://partner.example/private")).toBe(0);
  });

  it("a cross-origin destination reads its own policy before requesting the page, and is fetched when permitted", async () => {
    const { fetcher, calls } = make(VENUE_ROUTES);
    const snap = await fetcher.fetchSnapshot("https://venue.example/go-partner-ok");
    expect(snap.excerpt).toBe("partner-news");
    const policyAt = calls.findIndex((c) => c.url === "https://partner.example/robots.txt");
    const pageAt = calls.findIndex((c) => c.url === "https://partner.example/news");
    expect(policyAt).toBeGreaterThanOrEqual(0);
    expect(policyAt).toBeLessThan(pageAt);
    expect(pageCalls(calls, "https://partner.example/news")).toBe(1);
  });

  it("an unavailable destination policy (server error) fails closed and the page is never requested", async () => {
    const { fetcher, calls } = make({
      ...VENUE_ROUTES,
      "https://venue.example/go-relay": { status: 302, headers: { location: "https://relay.example/news" } },
      "https://relay.example/robots.txt": { status: 503 },
      "https://relay.example/news": { status: 200, body: "relay-news" },
    });
    await expect(fetcher.fetchSnapshot("https://venue.example/go-relay")).rejects.toMatchObject({ reason: "robots_disallowed" });
    expect(pageCalls(calls, "https://relay.example/news")).toBe(0);
  });

  it("a destination with no robots.txt (404) is allowed, as for the first origin", async () => {
    const { fetcher, calls } = make({
      ...VENUE_ROUTES,
      "https://venue.example/go-relay": { status: 302, headers: { location: "https://relay.example/news" } },
      "https://relay.example/news": { status: 200, body: "relay-news" },
    });
    const snap = await fetcher.fetchSnapshot("https://venue.example/go-relay");
    expect(snap.excerpt).toBe("relay-news");
    expect(calls.filter((c) => isPolicyRead(c.url) && c.url.startsWith("https://relay.example")).length).toBe(1);
  });
});

// A redirected robots.txt is not followed, so it is an unavailable policy and fails closed.
describe("robots.txt redirects fail closed", () => {
  const routes = (robots: Canned): Record<string, Canned> => ({
    "https://venue.example/robots.txt": { status: 200, body: "User-agent: *\nAllow: /" },
    "https://venue.example/go": { status: 302, headers: { location: "https://venue.example/events-ok" } },
    "https://venue.example/events-ok": { status: 200, body: "ok-venue" },
    "https://relay.example/robots.txt": robots,
    "https://relay.example/news": { status: 200, body: "relay-news" },
    "https://venue.example/go-relay": { status: 302, headers: { location: "https://relay.example/news" } },
  });
  const make = (robots: Canned) => {
    const t = routedTransport(routes(robots));
    return { ...t, fetcher: createPublicFetcher({ allowlist: ["venue.example", "relay.example"], transport: t.transport, now: () => NOW, maxBytes: 100_000, cacheTtlMs: 60_000 }) };
  };

  it("a destination whose robots.txt redirects is refused and its page is never requested", async () => {
    const { fetcher, calls } = make({ status: 301, headers: { location: "https://relay.example/elsewhere/robots.txt" } });
    await expect(fetcher.fetchSnapshot("https://venue.example/go-relay")).rejects.toMatchObject({ reason: "robots_disallowed" });
    expect(pageCalls(calls, "https://relay.example/news")).toBe(0);
  });

  it("the first origin's robots.txt redirect is refused and its page is never requested", async () => {
    const t = routedTransport({
      "https://venue.example/robots.txt": { status: 301, headers: { location: "https://venue.example/policy/robots.txt" } },
      "https://venue.example/events-ok": { status: 200, body: "ok-venue" },
    });
    const fetcher = createPublicFetcher({ allowlist: ["venue.example"], transport: t.transport, now: () => NOW, maxBytes: 100_000, cacheTtlMs: 0 });
    await expect(fetcher.fetchSnapshot("https://venue.example/events-ok")).rejects.toMatchObject({ reason: "robots_disallowed" });
    expect(pageCalls(t.calls, "https://venue.example/events-ok")).toBe(0);
  });
});

// Provenance at the fetcher: url is what was requested; finalUrl is where the page was actually read from.
describe("snapshot provenance from the fetcher", () => {
  it("after the single redirect, finalUrl is the destination and url stays the requested address", async () => {
    const t = routedTransport({
      "https://venue.example/robots.txt": { status: 200, body: "User-agent: *\nAllow: /" },
      "https://venue.example/go": { status: 302, headers: { location: "https://venue.example/events-ok" } },
      "https://venue.example/events-ok": { status: 200, body: "ok-venue" },
    });
    const fetcher = createPublicFetcher({ allowlist: ["venue.example"], transport: t.transport, now: () => NOW, maxBytes: 100_000, cacheTtlMs: 0 });
    const snap = await fetcher.fetchSnapshot("https://venue.example/go");
    expect(snap.url).toBe("https://venue.example/go");
    expect(snap.finalUrl).toBe("https://venue.example/events-ok");
  });

  it("without a redirect, finalUrl equals the requested URL", async () => {
    const t = routedTransport({
      "https://venue.example/robots.txt": { status: 200, body: "User-agent: *\nAllow: /" },
      "https://venue.example/events-ok": { status: 200, body: "ok-venue" },
    });
    const fetcher = createPublicFetcher({ allowlist: ["venue.example"], transport: t.transport, now: () => NOW, maxBytes: 100_000, cacheTtlMs: 0 });
    const snap = await fetcher.fetchSnapshot("https://venue.example/events-ok");
    expect(snap.finalUrl).toBe(snap.url);
  });
});
