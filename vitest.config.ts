import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const p = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@studio/core": p("./packages/core/src/index.ts"),
      "@studio/adapters": p("./packages/adapters/src/index.ts"),
      "@studio/testing": p("./packages/testing/src/index.ts"),
    },
  },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
