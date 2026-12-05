// CLI for the A9 local pilot. Synthetic data only.
//   init  --db <file> [--repo-root <dir>]                       create and seed a new store (refuses an existing path)
//   serve --db <file> --persona owner|friends [--port <n>]      serve 127.0.0.1 (port 0 = ephemeral; the chosen URL is printed)
import { resolve } from "node:path";
import { initPilotStore, startPilot, type Persona } from "./app";

const argv = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const usage = (): never => {
  console.error("usage: main.js init --db <file> [--repo-root <dir>] | main.js serve --db <file> --persona owner|friends [--port <n>]");
  process.exit(2);
};

const command = argv[0];
const dbArg = flag("--db");
if (!dbArg) usage();
const dbPath = resolve(dbArg!);
const repoRoot = resolve(flag("--repo-root") ?? process.cwd());

if (command === "init") {
  initPilotStore(dbPath, repoRoot);
  console.log(`SYNTHETIC pilot store initialized: ${dbPath}`);
} else if (command === "serve") {
  const persona = (flag("--persona") ?? "owner") as Persona;
  if (persona !== "owner" && persona !== "friends") usage();
  const port = Number(flag("--port") ?? "0");
  if (!Number.isInteger(port) || port < 0 || port > 65535) usage();
  const server = await startPilot({ dbPath, repoRoot, persona, port });
  console.log(`SYNTHETIC pilot (${persona}, read-only for friends) listening at ${server.url} db=${dbPath}`);
  const stop = () => { server.close().finally(() => process.exit(0)); };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
} else {
  usage();
}
