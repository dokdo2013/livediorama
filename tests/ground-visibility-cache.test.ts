import { expect, it } from "vitest";
import { GroundTrafficVisibilityCache } from "../src/renderer/diorama/airfield";

it("reuses decisions across fresh telemetry arrays and preserves new metadata", () => {
  const cache = new GroundTrafficVisibilityCache();
  let checks = 0;
  const resolve = () => { checks++; return new Set(["a"]); };
  const a = { id: "a", onGround: true, x: 1, y: 2, heading: 90, aircraftType: "A321", callsign: "old" };
  cache.filter([a], "loading", resolve);
  const updated = { ...a, callsign: "new" };
  expect(cache.filter([updated], "loading", resolve)).toEqual([updated]);
  expect(checks).toBe(1);
  cache.filter([updated], "44.5/35.8", resolve);
  expect(checks).toBe(2);
  cache.filter([{ ...updated, x: 1.0001 }], "44.5/35.8", resolve);
  expect(checks).toBe(3);
  cache.filter([{ ...updated, heading: 91 }], "44.5/35.8", resolve);
  expect(checks).toBe(4);
});

it("ignores airborne motion for ground checks and leaves telemetry count intact", () => {
  const cache = new GroundTrafficVisibilityCache();
  let checks = 0;
  const resolve = () => { checks++; return new Set<string>(); };
  const ground = { id: "ground", onGround: true, x: 1, y: 2, heading: 90, aircraftType: "B77W" };
  const air = { ...ground, id: "air", onGround: false };
  const telemetry = [ground, air];
  expect(cache.filter(telemetry, "ready", resolve)).toEqual([air]);
  const moved = { ...air, x: 900 };
  expect(cache.filter([ground, moved], "ready", resolve)).toEqual([moved]);
  expect(checks).toBe(1);
  expect(telemetry).toHaveLength(2);
  expect(cache.filter([moved], "ready", resolve)).toEqual([moved]);
  expect(checks).toBe(2);
});
