import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./src/gameplay/browser",
  testMatch: "field-command.spec.ts",
  outputDir: "node_modules/.cache/field-results",
  use: { baseURL: "http://127.0.0.1:4180", viewport: { width: 1280, height: 800 } },
  webServer: { command: "npm run dev -- --port 4180 --strictPort", url: "http://127.0.0.1:4180/field-command.html" },
});
