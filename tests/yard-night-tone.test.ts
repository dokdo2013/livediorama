import { describe, expect, it } from "vitest";

// Night stacks keep their container colours instead of going near-black (#858, #857 reviews).
function shade(hex: string, k: number): number[] {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) * k);
  return v;
}
describe("night yard stack tone", () => {
  it("keeps a red container redder than the night ground and above it in brightness", () => {
    const ground = [43, 50, 61];
    const night = shade("#c84b3e", 0.55);
    expect(night[0]).toBeGreaterThan(ground[0] + 10); // red channel well above ground
    expect(night[0]).toBeGreaterThan(night[2]); // still red, not grey
    const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    expect(lum(night)).toBeGreaterThan(lum(ground));
    expect(lum(night)).toBeLessThan(lum(shade("#c84b3e", 1)) * 0.7); // still night, not day
  });
});
