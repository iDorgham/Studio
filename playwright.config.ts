// Browser acceptance for the local synthetic pilot. Each test starts its own loopback server, so there is no webServer here.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: [["list"]],
  outputDir: "test-results",
  use: { headless: true, serviceWorkers: "block" },
});
