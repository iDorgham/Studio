import { FetchRefusedError, sha256Hex } from "@studio/core";

/** Production transport: GET only, redirects returned to the fetcher (never followed here), 15 s timeout. */
export const nodeTransport: FetchTransport = async ({ method, url }) => {
  const res = await fetch(url, { method, redirect: "manual", signal: AbortSignal.timeout(15_000), headers: { "user-agent": "StudioP0/0.1" } });
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
  return { status: res.status, body: await res.text(), headers };
};

export interface FetchTransport { (req: { method: string; url: string }): Promise<{ status: number; body: string; headers: Record<string, string> }> }
export interface Snapshot { url: string; fetchedAt: string; contentHash: string; excerpt: string; evidenceState: "unverified-unavailable" }
interface Rule { type: "allow" | "disallow"; path: string }

const LOGIN_PATH = /(^|\/)(login|log-in|signin|sign-in|auth)(\/|$|\?)/i;

function parseRobots(body: string): Rule[] {
  const rules: Rule[] = [];
  let applies = false;
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === "user-agent") applies = value === "*";
    else if (applies && (key === "allow" || key === "disallow") && value !== "") rules.push({ type: key, path: value });
  }
  return rules;
}

/** Longest matching rule wins; on a tie, allow. */
function robotsAllows(rules: Rule[], path: string): boolean {
  let best: Rule | undefined;
  for (const r of rules) {
    if (!path.startsWith(r.path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.type === "allow")) best = r;
  }
  return !best || best.type === "allow";
}

export function createPublicFetcher(cfg: { allowlist: string[]; transport: FetchTransport; now: () => string; maxBytes: number; cacheTtlMs: number }) {
  const cache = new Map<string, { snap: Snapshot; at: number }>();
  const robotsCache = new Map<string, { rules: Rule[]; at: number }>();

  const allowedHost = (host: string) => cfg.allowlist.some((d) => host === d || host.endsWith("." + d));

  function checkUrl(u: URL) {
    if (u.protocol !== "https:") throw new FetchRefusedError("not_https");
    if (u.username || u.password || !allowedHost(u.hostname)) throw new FetchRefusedError("domain_not_allowlisted");
  }

  async function robotsFor(origin: string, nowMs: number): Promise<Rule[]> {
    const hit = robotsCache.get(origin);
    if (hit && nowMs - hit.at < cfg.cacheTtlMs) return hit.rules;
    const res = await cfg.transport({ method: "GET", url: `${origin}/robots.txt` });
    let rules: Rule[] = [];
    if (res.status === 200) rules = parseRobots(res.body);
    else if (res.status >= 500 || res.status === 429) throw new FetchRefusedError("robots_disallowed");
    robotsCache.set(origin, { rules, at: nowMs });
    return rules;
  }

  async function fetchSnapshot(url: string): Promise<Snapshot> {
    const nowIso = cfg.now();
    const nowMs = Date.parse(nowIso);
    const cached = cache.get(url);
    if (cached && nowMs - cached.at < cfg.cacheTtlMs) return cached.snap;

    const u = new URL(url);
    checkUrl(u);
    const rules = await robotsFor(u.origin, nowMs);
    if (!robotsAllows(rules, u.pathname + u.search)) throw new FetchRefusedError("robots_disallowed");

    let res = await cfg.transport({ method: "GET", url: u.href });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers["location"];
      if (!loc) throw new FetchRefusedError("http_error");
      const next = new URL(loc, u);
      if (next.protocol !== "https:" || next.username || next.password || !allowedHost(next.hostname)) {
        throw new FetchRefusedError("redirect_off_allowlist");
      }
      if (LOGIN_PATH.test(next.pathname + next.search)) throw new FetchRefusedError("login_required");
      res = await cfg.transport({ method: "GET", url: next.href });
    }
    if (res.status === 401 || res.status === 403) throw new FetchRefusedError("login_required");
    if (res.status !== 200) throw new FetchRefusedError("http_error");
    if (Buffer.byteLength(res.body, "utf8") > cfg.maxBytes) throw new FetchRefusedError("too_large");

    const snap: Snapshot = {
      url: u.href, fetchedAt: nowIso, contentHash: sha256Hex(res.body), excerpt: res.body.slice(0, 500), evidenceState: "unverified-unavailable",
    };
    cache.set(url, { snap, at: nowMs });
    return snap;
  }

  return { fetchSnapshot };
}
