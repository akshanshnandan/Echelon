import { defineConfig } from "@playwright/test";

const production = process.env.FIELD_BASE_URL;
export default defineConfig({
  testDir: "./src/gameplay/browser",
  testMatch: "field-command.spec.ts",
  outputDir: "node_modules/.cache/field-results",
  use: { baseURL: production ?? "http://127.0.0.1:4180", viewport: { width: 1280, height: 800 } },
  webServer: production ? undefined : { command: "npm run dev -- --port 4180 --strictPort", url: "http://127.0.0.1:4180/field-command.html" },
});
