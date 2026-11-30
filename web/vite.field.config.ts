import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vite.config.ts";

export default mergeConfig(base, defineConfig({
  build: { outDir: "dist-field", rollupOptions: { input: "field-command.html" } },
}));
