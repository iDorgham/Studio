import { FetchRefusedError, sha256Hex } from "@studio/core";

export interface FetchTransport { (req: { method: string; url: string }): Promise<{ status: number; body: string; headers: Record<string, string> }> }
export interface Snapshot { url: string; finalUrl: string; fetchedAt: string; contentHash: string; excerpt: string; evidenceState: "unverified-unavailable" }
interface Rule { type: "allow" | "disallow"; path: string }
interface Group { agents: string[]; rules: Rule[] }

/** Product token this fetcher identifies as. robots.txt groups are matched against it case-insensitively. */
export const ROBOTS_PRODUCT_TOKEN = "StudioP0";
export const USER_AGENT = "StudioP0/0.1";

export interface NodeTransportOptions { maxBytes: number; timeoutMs?: number; fetchImpl?: typeof fetch }

/** Production transport: GET only, redirects returned to the fetcher (never followed here). Reads the body as a stream
 *  and stops at maxBytes, so an oversized page is never retained. Timeout is enforced by the abort signal. */
export function createNodeTransport(opts: NodeTransportOptions): FetchTransport {
  const doFetch = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 15_000;
  return async ({ method, url }) => {
    const res = await doFetch(url, { method, redirect: "manual", signal: AbortSignal.timeout(timeoutMs), headers: { "user-agent": USER_AGENT } });
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
    if (!res.body) return { status: res.status, body: "", headers };
    const declared = res.headers.get("content-length");
    if (declared !== null && Number(declared) > opts.maxBytes) {
      await res.body.cancel();
      throw new FetchRefusedError("too_large");
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > opts.maxBytes) {
        await reader.cancel();
        throw new FetchRefusedError("too_large");
      }
      chunks.push(value);
    }
    return { status: res.status, body: Buffer.concat(chunks).toString("utf8"), headers };
  };
}

const LOGIN_PATH = /(^|\/)(login|log-in|signin|sign-in|auth)(\/|$|\?)/i;

/** RFC 9309 grouping: consecutive user-agent lines form one group; a user-agent line after rules starts a new group. */
function parseRobots(body: string): Group[] {
  const groups: Group[] = [];
  let current: Group | undefined;
  let sawRule = false;
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === "user-agent") {
      if (!current || sawRule) {
        current = { agents: [], rules: [] };
        groups.push(current);
        sawRule = false;
      }
      current.agents.push(value.toLowerCase());
    } else if ((key === "allow" || key === "disallow") && current) {
      sawRule = true;
      if (value !== "") current.rules.push({ type: key === "allow" ? "allow" : "disallow", path: value });
    }
  }
  return groups;
}

/** Groups naming our product token win; their rules are merged. Otherwise the "*" groups apply. */
function rulesFor(groups: Group[], token: string): Rule[] {
  const t = token.toLowerCase();
  const specific = groups.filter((g) => g.agents.includes(t));
  const chosen = specific.length ? specific : groups.filter((g) => g.agents.includes("*"));
  return chosen.flatMap((g) => g.rules);
}

/** Longest match wins. A tie resolves to disallow. A disallow with "*" or "$" is treated as its literal prefix (blocks more);
 *  an allow with "*" or "$" is ignored (allows less). These are the conservative readings for unsupported patterns. */
function robotsAllows(rules: Rule[], path: string): boolean {
  let best: { type: "allow" | "disallow"; len: number } | undefined;
  for (const r of rules) {
    const prefix = r.path.replace(/[*$].*$/, "");
    if (r.type === "allow" && /[*$]/.test(r.path)) continue;
    if (!path.startsWith(prefix)) continue;
    const len = prefix.length;
    if (!best || len > best.len || (len === best.len && r.type === "disallow")) best = { type: r.type, len };
  }
  return !best || best.type === "allow";
}

export function createPublicFetcher(cfg: { allowlist: string[]; transport: FetchTransport; now: () => string; maxBytes: number; cacheTtlMs: number }) {
  const cache = new Map<string, { snap: Snapshot; at: number }>();
  const robotsCache = new Map<string, { groups: Group[]; at: number }>();

  const allowedHost = (host: string) => cfg.allowlist.some((d) => host === d || host.endsWith("." + d));

  function checkUrl(u: URL) {
    if (u.protocol !== "https:") throw new FetchRefusedError("not_https");
    if (u.username || u.password || !allowedHost(u.hostname)) throw new FetchRefusedError("domain_not_allowlisted");
  }

  async function robotsFor(origin: string, nowMs: number): Promise<Group[]> {
    const hit = robotsCache.get(origin);
    if (hit && nowMs - hit.at < cfg.cacheTtlMs) return hit.groups;
    const res = await cfg.transport({ method: "GET", url: `${origin}/robots.txt` });
    let groups: Group[] = [];
    if (res.status === 200) groups = parseRobots(res.body);
    else if (res.status >= 500 || res.status === 429) throw new FetchRefusedError("robots_disallowed");
    // Redirects are not followed here, so a redirected robots.txt is an unavailable policy: fail closed.
    else if (res.status >= 300 && res.status < 400) throw new FetchRefusedError("robots_disallowed");
    robotsCache.set(origin, { groups, at: nowMs });
    return groups;
  }

  async function fetchSnapshot(url: string): Promise<Snapshot> {
    const nowIso = cfg.now();
    const nowMs = Date.parse(nowIso);
    const cached = cache.get(url);
    if (cached && nowMs - cached.at < cfg.cacheTtlMs) return cached.snap;

    const u = new URL(url);
    checkUrl(u);
    const groups = await robotsFor(u.origin, nowMs);
    if (!robotsAllows(rulesFor(groups, ROBOTS_PRODUCT_TOKEN), u.pathname + u.search)) throw new FetchRefusedError("robots_disallowed");

    let res = await cfg.transport({ method: "GET", url: u.href });
    let finalHref = u.href;
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers["location"];
      if (!loc) throw new FetchRefusedError("http_error");
      const next = new URL(loc, u);
      if (next.protocol !== "https:" || next.username || next.password || !allowedHost(next.hostname)) {
        throw new FetchRefusedError("redirect_off_allowlist");
      }
      if (LOGIN_PATH.test(next.pathname + next.search)) throw new FetchRefusedError("login_required");
      // The destination's own robots policy is read (cached per origin) and applied before the destination page is requested.
      const nextGroups = await robotsFor(next.origin, nowMs);
      if (!robotsAllows(rulesFor(nextGroups, ROBOTS_PRODUCT_TOKEN), next.pathname + next.search)) throw new FetchRefusedError("robots_disallowed");
      finalHref = next.href;
      res = await cfg.transport({ method: "GET", url: next.href });
    }
    if (res.status === 401 || res.status === 403) throw new FetchRefusedError("login_required");
    if (res.status !== 200) throw new FetchRefusedError("http_error");
    if (Buffer.byteLength(res.body, "utf8") > cfg.maxBytes) throw new FetchRefusedError("too_large");

    const snap: Snapshot = {
      url: u.href, finalUrl: finalHref, fetchedAt: nowIso, contentHash: sha256Hex(res.body), excerpt: res.body.slice(0, 500), evidenceState: "unverified-unavailable",
    };
    cache.set(url, { snap, at: nowMs });
    return snap;
  }

  return { fetchSnapshot };
}
