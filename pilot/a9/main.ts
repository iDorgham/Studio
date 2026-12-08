// CLI for the A9 local pilot. Synthetic data only.
//   init  --db <file> [--repo-root <dir>]                       create and seed a new store (refuses an existing path)
//   serve --db <file> --persona owner|friends [--port <n>]      serve 127.0.0.1 (port 0 = ephemeral; opens the default browser)
// serve never chooses a role for you: --persona must be given explicitly, and a missing or unknown role is refused before any
// store is opened or any server is started.
import { realpathSync, writeSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { platform } from "node:os";
import { resolve } from "node:path";
import { initPilotStore, startPilot, type Persona } from "./app";

export const USAGE = "usage: main.js init --db <file> [--repo-root <dir>] | main.js serve --db <file> --persona owner|friends [--port <n>]";

export type CliPlan =
  | { kind: "usage"; message: string }
  | { kind: "init"; dbPath: string; repoRoot: string }
  | { kind: "serve"; dbPath: string; repoRoot: string; persona: Persona; port: number };

/** Parses the command line. Touches no file and no network; a store is opened only by the caller of an init or serve plan. */
export function parseCli(argv: readonly string[], cwd: string): CliPlan {
  const flag = (name: string): string | undefined => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const refuse = (reason: string): CliPlan => ({ kind: "usage", message: `${reason}\n${USAGE}` });
  // A value flag with no value, or one followed by another option, is refused. Otherwise a trailing "--port" would become 0.
  const VALUE_FLAGS = ["--db", "--repo-root", "--persona", "--port"];
  const missingValue = VALUE_FLAGS.find((name) => {
    const i = argv.indexOf(name);
    if (i < 0) return false;
    const next = argv[i + 1];
    return next === undefined || next.startsWith("--");
  });
  if (missingValue !== undefined) return refuse(`${missingValue} needs a value`);

  const command = argv[0];
  const dbArg = flag("--db");
  if (!dbArg) return refuse("--db <file> is required");
  const dbPath = resolve(cwd, dbArg);
  const repoRoot = resolve(cwd, flag("--repo-root") ?? cwd);

  if (command === "init") return { kind: "init", dbPath, repoRoot };
  if (command === "serve") {
    const personaArg = flag("--persona");
    if (personaArg !== "owner" && personaArg !== "friends") {
      return refuse("serve needs an explicit role: --persona owner or --persona friends (there is no default role)");
    }
    const port = Number(flag("--port") ?? "0");
    if (!Number.isInteger(port) || port < 0 || port > 65535) return refuse("--port must be an integer from 0 to 65535");
    return { kind: "serve", dbPath, repoRoot, persona: personaArg, port };
  }
  return refuse("unknown or missing command: use init or serve");
}

async function runCli(plan: CliPlan): Promise<void> {
  if (plan.kind === "usage") {
    console.error(plan.message);
    process.exit(2);
  }
  if (plan.kind === "init") {
    initPilotStore(plan.dbPath, plan.repoRoot);
    console.log(`SYNTHETIC pilot store initialized: ${plan.dbPath}`);
    return;
  }
  const server = await startPilot({ dbPath: plan.dbPath, repoRoot: plan.repoRoot, persona: plan.persona, port: plan.port });
  console.log(`SYNTHETIC pilot (${plan.persona}, read-only for friends) listening at ${server.url} db=${plan.dbPath}`);
  const entryFd = process.env.STUDIO_PILOT_ACCESS_FD;
  if (entryFd !== undefined) {
    const fd = Number(entryFd);
    if (!Number.isSafeInteger(fd) || fd < 3) throw new Error("STUDIO_PILOT_ACCESS_FD must name an open descriptor 3 or higher");
    writeSync(fd, `${server.entryUrl}\n`);
  } else {
    console.log("Opening the local pilot in your default browser; the access token is not written to the terminal.");
    openInDefaultBrowser(server.entryUrl);
  }
  const stop = () => { server.close().finally(() => process.exit(0)); };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

interface HandlerProcess {
  once(event: "error" | "exit", listener: (code: number | null) => void): unknown;
  unref(): void;
}
type Launch = (command: string, args: string[]) => HandlerProcess;
const launchDetached: Launch = (command, args) => spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true });

/** Hands the access link to the system URL handler. Failures are reported with a fixed message, never with the link. */
export function openInDefaultBrowser(url: string, launch: Launch = launchDetached, report: (message: string) => void = console.error): void {
  const [command, args]: [string, string[]] = platform() === "win32"
    ? ["rundll32.exe", ["url.dll,FileProtocolHandler", url]]
    : platform() === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  const failed = () => report("Could not open a browser automatically. Configure a default browser and restart the pilot; the access token was withheld.");
  const handler = launch(command, args);
  handler.once("error", failed);
  // A handler that starts but exits non-zero (or is killed) did not open anything either.
  handler.once("exit", (code) => { if (code !== 0) failed(); });
  handler.unref();
}

/**
 * True when argv1 names this module's file. Both sides are resolved to real paths first, so a junction or symlink to the build
 * output still counts. If a path cannot be resolved, the plain resolved paths are compared instead.
 */
export function isEntryPoint(argv1: string | undefined, moduleUrl: string): boolean {
  if (argv1 === undefined) return false;
  const self = fileURLToPath(moduleUrl);
  try {
    return realpathSync.native(argv1) === realpathSync.native(self);
  } catch {
    return resolve(argv1) === resolve(self);
  }
}

// Runs only when this file is the entry point, so importing it (as the tests do) has no side effects.
if (isEntryPoint(process.argv[1], import.meta.url)) {
  await runCli(parseCli(process.argv.slice(2), process.cwd()));
}
