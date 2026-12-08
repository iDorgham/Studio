// Test client for the pilot's per-launch access link: exchanges its fragment token for the HttpOnly session cookie.
import { startPilot as launch, type PilotServer } from "../pilot/a9/app";

const jar = new Map<string, string>();

/** startPilot plus the sign-in a browser would do. Use the plain one only to test what an unsigned caller gets. */
export const startPilot = async (opts: Parameters<typeof launch>[0]): Promise<PilotServer> => signIn(await launch(opts));

export async function signIn(server: PilotServer): Promise<PilotServer> {
  const token = new URL(server.entryUrl).hash.slice(1);
  const res = await fetch(`${server.url}/api/session`, {
    method: "POST",
    headers: { origin: server.url, "content-type": "application/json" },
    body: JSON.stringify({ token }),
  });
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  if (res.status !== 204 || !cookie) throw new Error(`pilot sign-in failed with status ${res.status}`);
  jar.set(server.url, cookie);
  return server;
}

export const cookieOf = (base: string): string => jar.get(base) ?? "";
