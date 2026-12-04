import { defineConfig } from "vite";

export default defineConfig({
  build: { ssr: "src/multiplayer/server.ts", outDir: "dist-online", target: "node24" },
});
