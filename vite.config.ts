import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { defineConfig, type Plugin } from "vite";

const MODELS_DIR = path.resolve(__dirname, "public/models");

/**
 * Content hash of every baked model, so `ModelLibrary` can request `name.ldm.gz?v=<hash>` and the
 * file can be cached as immutable (public/_headers). A changed model gets a new URL.
 */
function modelVersions(): Record<string, string> {
  if (!existsSync(MODELS_DIR)) return {};
  const out: Record<string, string> = {};
  for (const f of readdirSync(MODELS_DIR)) {
    if (!f.endsWith(".ldm")) continue;
    out[f.slice(0, -4)] = createHash("sha256").update(readFileSync(path.join(MODELS_DIR, f))).digest("hex").slice(0, 10);
  }
  return out;
}

/**
 * Cloudflare Pages does not compress `application/octet-stream`, so the 6.3 MB of `.ldm` models went
 * out raw (ship-container-large: 355 KB, 79 KB gzipped). Write a gzip copy next to every model in the
 * build output; the loader decompresses it with `DecompressionStream`.
 */
function gzipModels(): Plugin {
  let outDir = "dist";
  return {
    name: "livediorama-gzip-models",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const dir = path.join(outDir, "models");
      if (!existsSync(dir)) return;
      for (const f of readdirSync(dir)) {
        if (!f.endsWith(".ldm")) continue;
        writeFileSync(path.join(dir, `${f}.gz`), gzipSync(readFileSync(path.join(dir, f)), { level: 9 }));
      }
    },
  };
}

export default defineConfig({
  publicDir: "public",
  define: {
    __LDM_VERSIONS__: JSON.stringify(modelVersions()),
  },
  plugins: [gzipModels()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: true,
  },
});
