import { copyFileSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

// Build the browser bundle (src/client/main.js) with htmx and the shared
// logic. The plain static files stay at the repo root (assets, manifest, sw.js)
// so scripts/pi-deploy.sh keeps its paths; copy them into dist after each build.
const copyStatic = (): Plugin => ({
  name: "foodienod-copy-static",
  closeBundle() {
    const root = process.cwd();
    const out = resolve(root, "dist");
    cpSync(resolve(root, "assets"), resolve(out, "assets"), { recursive: true });
    for (const file of ["manifest.webmanifest", "sw.js"]) {
      copyFileSync(resolve(root, file), resolve(out, file));
    }
    // MapLibre ships its own control/canvas stylesheet; the server page links it
    // at a stable path, so copy it next to the other static assets.
    try {
      copyFileSync(
        resolve(root, "node_modules/maplibre-gl/dist/maplibre-gl.css"),
        resolve(out, "assets/maplibre-gl.css"),
      );
    } catch {
      // The map stylesheet is optional for a build without MapLibre.
    }
    // Keep a simple index.html copy for static hosts; the Node server renders
    // the real shell for the htmx page.
    const page = resolve(out, "index.html");
    try {
      const html = readFileSync(page, "utf8").replace(
        /href="\.\/assets\/manifest-[^"]+\.webmanifest"/,
        'href="./manifest.webmanifest"',
      );
      writeFileSync(page, html);
    } catch {
      // The server renders its own page; a missing Vite index.html is fine.
    }
  },
});

export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    manifest: true,
    rollupOptions: {
      input: resolve(process.cwd(), "src/client/main.js"),
      output: {
        entryFileNames: "assets/main-[hash].js",
        chunkFileNames: "assets/chunk-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
  plugins: [copyStatic()],
});
