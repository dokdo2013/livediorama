import { describe, expect, it } from "vitest";
import { TimeEngine } from "../src/core/time-engine";
import { HarborEventFeed, formatClockShort } from "../src/scenes/harbor-feed";

describe("log clock follows the scene clock", () => {
  it("a system line reuses the panel clock face", () => {
    expect(formatClockShort("15:29:09")).toBe("15:29");
    expect(formatClockShort("")).toBe("--:--");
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

  it("a system line is stamped from the scene clock source, not Date.now()", () => {
    // 2026-12-07 Grand Central review: the panel read 05:10 EST while log lines read 00:29, because
    // a line was formatted from the host wall clock instead of the scene clock the panel shows.
    const feed = new HarborEventFeed();
    feed.setClockSource(() => ({ text: "04:58", epochMs: Date.parse("2026-12-07T09:58:00Z") }));
    feed.pushSystem("logSceneSwitched", { scene: "new-york-gct" });
    expect(feed.events[0].time).toBe("04:58");
  });

  it("falls back to the last frame clock when no source is wired in", () => {
    const feed = new HarborEventFeed();
    feed.setClock("07:12");
    feed.pushSystem("logSceneSwitched", { scene: "x" });
    expect(feed.events[0].time).toBe("07:12");
  });
});
