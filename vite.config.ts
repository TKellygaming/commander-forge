import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { readFileSync } from "fs";

/**
 * Card Scanner OCR files (Tesseract worker, wasm core, English model) come
 * straight from node_modules and are served at /ocr/* – no CDN, no extra repo files.
 */
function ocrAssets(): Plugin {
  const root = import.meta.dirname;
  const files: Record<string, string> = {
    "/ocr/worker.min.js": "node_modules/tesseract.js/dist/worker.min.js",
    "/ocr/core/tesseract-core-lstm.wasm.js": "node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js",
    "/ocr/core/tesseract-core-simd-lstm.wasm.js": "node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
    "/ocr/core/tesseract-core-relaxedsimd-lstm.wasm.js": "node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
    "/ocr/lang/eng.traineddata.gz": "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  };
  return {
    name: "commander-forge-ocr-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? "").split("?")[0];
        const file = files[url];
        if (!file) return next();
        res.setHeader("Content-Type", url.endsWith(".js") ? "text/javascript" : "application/octet-stream");
        res.end(readFileSync(path.join(root, file)));
      });
    },
    generateBundle() {
      for (const [url, file] of Object.entries(files)) {
        this.emitFile({ type: "asset", fileName: url.slice(1), source: readFileSync(path.join(root, file)) });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), ocrAssets()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  css: {
    postcss: {
      plugins: [],
    },
  },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: true,
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});
