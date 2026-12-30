import { defineConfig } from "vitest/config";

// Unit tests only. The browser tests are Playwright's: see playwright.config.ts.
export default defineConfig({
  test: { include: ["tests/unit/**/*.test.ts"] },
});
