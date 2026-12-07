import fs from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Second pass on the airport night look (2026-12-07). After the first night pass the review still
 * read Heathrow as NIGHT-DARK ("terminals have no lit windows or floors; only floodlight circles on
 * the ground") and Incheon as NIGHT-OVERLIT ("the amber grid plus large, densely spaced white runway
 * edge lights clearly dominate the image"). So: terminal roofs get a warm parapet line and wash, and
 * the runway edge / approach lights shrink.
 */
const src = fs.readFileSync("src/renderer/airport-map-layer.ts", "utf8");

describe("airport night lighting, second pass", () => {
  it("lights terminal roofs with a warm parapet line and wash", () => {
    expect(/if \(b\.isTerminal && palette\.night > 0\.3\)/.test(src)).toBe(true);
    expect(/rgba\(255, 214, 152, \$\{\(0\.5 \* palette\.night\)/.test(src)).toBe(true);
  });

  it("keeps the runway edge halo and core small", () => {
    // Edge halo was 4.2 px at alpha 0.24; now 2.9 px at 0.16, core 1.5 -> 1.15 at 0.92 -> 0.78.
    expect(/globalAlpha = 0\.16 \* nightGlow/.test(src)).toBe(true);
    expect(/arc\(p\.sx, p\.sy, 2\.9, 0, Math\.PI \* 2\)/.test(src)).toBe(true);
    expect(/arc\(p\.sx, p\.sy, 1\.15, 0, Math\.PI \* 2\)/.test(src)).toBe(true);
  });

  it("keeps the approach barrettes and flasher glow subdued", () => {
    expect(/globalAlpha = 0\.52 \* nightGlow/.test(src)).toBe(true);
    expect(/arc\(q\.sx, q\.sy, 0\.95, 0, Math\.PI \* 2\)/.test(src)).toBe(true);
    expect(/arc\(p\.sx, p\.sy, 4\.6, 0, Math\.PI \* 2\)/.test(src)).toBe(true);
  });
});
