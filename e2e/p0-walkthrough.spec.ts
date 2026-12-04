// Playwright acceptance for A9 and A30 (P0). Marked fixme until the web app exists (step 3).
// Install: pnpm add -D @playwright/test && pnpm exec playwright install chromium (approved by Dorgham).
import { test } from "@playwright/test";

for (const viewport of [{ name: "desktop", width: 1440, height: 900 }, { name: "handset", width: 390, height: 844 }]) {
  test.describe(`A9 owner walk-through (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });
    test.fixme("select Lodge + week 2027-01-04; inspect cited research; accept/reject/hold; draft; revise; approve; record WhatsApp decision; export; reopen and see it persisted", async () => {});
    test.fixme("anonymous request for private local data is denied; fixtures are labelled SYNTHETIC", async () => {});
    test.fixme("separate Friends isolation check: no Lodge text anywhere in UI, API responses or export", async () => {});
  });
}
test.describe("A30 accessibility (P0 scope)", () => {
  test.fixme("the whole research-to-export path is operable by keyboard with visible focus, on both viewports", async () => {});
  test.fixme("Arabic renders right-to-left with mixed Arabic/English text isolated; dates and export match the UI; light and dark parity", async () => {});
  test.fixme("rendered PDF export shows Arabic shaped correctly (visual snapshot)", async () => {});
});
