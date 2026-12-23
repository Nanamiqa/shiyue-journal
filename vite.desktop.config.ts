import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "desktop/renderer",
  base: "./",
  publicDir: "../../public",
  plugins: [react(), {
    name: "shiyue-offline-onnx",
    generateBundle() {
      for (const ext of ["wasm", "mjs"]) {
        const name = "ort-wasm-simd-threaded.asyncify." + ext;
        this.emitFile({type:"asset", fileName:"runtime/" + name,
          source:readFileSync(resolve("node_modules/onnxruntime-web/dist",name))});
      }
    },
  }],
  build: {
    outDir: "../../desktop-dist",
    emptyOutDir: true,
  },
});
