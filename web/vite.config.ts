import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: {
    "import.meta.env.VITE_LOCAL_EXPERIMENTAL": JSON.stringify(mode === "local-preview" ? "1" : "0"),
    "import.meta.env.VITE_UNIFIED_PREVIEW": JSON.stringify(mode === "unified-preview" ? "1" : "0"),
  },
  build: { rollupOptions: { input: { index: "index.html", fieldCommand: "field-command.html", multiplayer: "multiplayer.html", earlyAccess: "early-access.html",
    ...(mode === "unified-preview" ? { arena: "experimental/battlefield/index.html" } : {}) } } },
  server: { proxy: { "/api/multiplayer": { target: "http://127.0.0.1:8790", changeOrigin: false, ws: true },
    "/api": "http://127.0.0.1:8000" } },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
}));
