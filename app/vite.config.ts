import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import { viteSingleFile } from "vite-plugin-singlefile";
// One self-contained index.html: DeWEB serves static files from an on-chain container, so the fewer files the better.
export default defineConfig({
  plugins: [preact(), viteSingleFile()],
  define: { global: "globalThis" },
  build: { emptyOutDir: false, target: "es2022", assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 5000 },
});
