import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { inflateIfGzip, modelUrl, parseLdm } from "../src/renderer/models/ldm";

/** Models travel gzipped and versioned (2026-12-12); the parsed model must be byte-identical. */
describe("model transport", () => {
  const raw = readFileSync(new URL("../public/models/ship-container-large.ldm", import.meta.url));
  const rawBuf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);

  it("inflates a gzip copy to the same model", async () => {
    const gz = gzipSync(raw, { level: 9 });
    expect(gz.byteLength).toBeLessThan(raw.byteLength / 3);
    const inflated = await inflateIfGzip(gz.buffer.slice(gz.byteOffset, gz.byteOffset + gz.byteLength));
    const a = parseLdm(inflated);
    const b = parseLdm(rawBuf);
    expect(a.vertexCount).toBe(b.vertexCount);
    expect(Buffer.from(a.vertices).equals(Buffer.from(b.vertices))).toBe(true);
  });

  it("passes an already inflated body through", async () => {
    expect(await inflateIfGzip(rawBuf)).toBe(rawBuf);
  });

  it("builds the plain URL when the build has no hash for the name", () => {
    expect(modelUrl("/models/", "no-such-model", false)).toBe("/models/no-such-model.ldm");
    expect(modelUrl("/models/", "no-such-model", true)).toBe("/models/no-such-model.ldm.gz");
  });
});

describe("Pages routing and caching", () => {
  it("keeps static files out of the Functions middleware", () => {
    const routes = JSON.parse(readFileSync(new URL("../public/_routes.json", import.meta.url), "utf8")) as {
      include: string[];
      exclude: string[];
    };
    expect(routes.include).toEqual(["/*"]);
    for (const p of ["/assets/*", "/models/*", "/scenes/*", "/data/*"]) expect(routes.exclude).toContain(p);
    // The API barrier lives in the middleware: /api must never be excluded.
    expect(routes.exclude.some((p) => p.startsWith("/api"))).toBe(false);
  });

  it("caches hashed assets and versioned models as immutable", () => {
    const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
    expect(headers).toMatch(/\/assets\/\*\n\s+Cache-Control: public, max-age=31536000, immutable/);
    expect(headers).toMatch(/\/models\/\*\n\s+Cache-Control: public, max-age=31536000, immutable/);
  });
});
