import { copyFileSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

// The plain static files stay at the repo root (assets, manifest, sw.js) so
// scripts/pi-deploy.sh keeps its paths. Copy them into dist after each build.
const copyStatic = (): Plugin => ({
  name: "foodienod-copy-static",
  closeBundle() {
    const root = process.cwd();
    const out = resolve(root, "dist");
    cpSync(resolve(root, "assets"), resolve(out, "assets"), { recursive: true });
    for (const file of ["manifest.webmanifest", "sw.js"]) {
      copyFileSync(resolve(root, file), resolve(out, file));
    }
    // Keep the manifest at the site root so its relative icon paths work.
    const page = resolve(out, "index.html");
    const html = readFileSync(page, "utf8").replace(
      /href="\.\/assets\/manifest-[^"]+\.webmanifest"/,
      'href="./manifest.webmanifest"',
    );
    writeFileSync(page, html);
  },
});

export default defineConfig({
  base: "./",
  build: { outDir: "dist", emptyOutDir: true },
  plugins: [copyStatic()],
});
