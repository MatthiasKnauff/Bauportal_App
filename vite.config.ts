import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// Die Windows-App des Bauportals: der PDF-Editor (Unterordner editor/, als git submodule) mit dem Bauportal als Reiter davor
export default defineConfig({
  clearScreen: false,
  server: { port: 1430, strictPort: true },
  envPrefix: ["VITE_", "TAURI_"],
  resolve: {
    alias: {
      // Symbole des Editors direkt aus dem Paketordner (das Paket gibt die SVG-Dateien nicht frei)
      "tabler-svg": fileURLToPath(new URL("./node_modules/@tabler/icons/icons/outline", import.meta.url)),
    },
  },
  build: { target: "es2022", chunkSizeWarningLimit: 4000 },
});
