import { defineConfig } from "vite";

export default defineConfig({
  build: { ssr: "src/arena-v2/worker.ts", outDir: "dist-online", emptyOutDir: false, target: "node24",
    rollupOptions: { output: { entryFileNames: "arena-worker.js" } } },
});
