// Resolver for the emitted build (tsc output) only. Maps the workspace aliases and extensionless relative imports.
// Enabled by pilot/a9/register.mjs; requires STUDIO_BUILD_ROOT to point at the tsc output directory.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const buildRoot = process.env.STUDIO_BUILD_ROOT;

export async function resolve(specifier, context, nextResolve) {
  if (buildRoot && specifier.startsWith("@studio/")) {
    const pkg = specifier.slice("@studio/".length);
    return { url: pathToFileURL(join(buildRoot, "packages", pkg, "src", "index.js")).href, shortCircuit: true };
  }
  if (buildRoot && context.parentURL && (specifier.startsWith("./") || specifier.startsWith("../")) && !/\.m?js$/.test(specifier)) {
    const base = fileURLToPath(new URL(specifier, context.parentURL));
    for (const candidate of [`${base}.js`, join(base, "index.js")]) {
      if (existsSync(candidate)) return { url: pathToFileURL(candidate).href, shortCircuit: true };
    }
  }
  return nextResolve(specifier, context);
}
