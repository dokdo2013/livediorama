import { describe, expect, it } from "vitest";
import { TimeEngine } from "../src/core/time-engine";
import { formatClockShort } from "../src/scenes/harbor-feed";

describe("log clock follows the scene time zone", () => {
  it("a system line reuses the panel clock face", () => {
    // 2026-12-07 reviews: Hong Kong logged 13:59 next to a 15:29 clock, New York logged 17:31 next
    // to 03:31 EST. The system line was pinned to KST while the panel used the scene offset.
    expect(formatClockShort("15:29:09")).toBe("15:29");
    expect(formatClockShort("03:31:00")).toBe("03:31");
  });

  it("gives a placeholder rather than a broken face before the first clock arrives", () => {
    expect(formatClockShort("")).toBe("--:--");
    expect(formatClockShort("xx")).toBe("--:--");
  });

  it("the engine's clock follows the scene offset, not the host zone", () => {
    const t = new TimeEngine();
    const mins = (s: string): number => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
    t.setTimezone(540, "KST");
    const kst = mins(t.getLocalTimeString(false));
    t.setTimezone(480, "HKT");
    const hkt = mins(t.getLocalTimeString(false));
    t.setTimezone(-300, "EST");
    const est = mins(t.getLocalTimeString(false));
    expect((kst - hkt + 1440) % 1440).toBe(60);
    expect((hkt - est + 1440) % 1440).toBe(780);
  });
});
