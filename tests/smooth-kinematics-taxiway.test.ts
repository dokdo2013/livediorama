import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  compileSmoothPath,
  sampleSmoothPath,
  shortestAngleDeltaDeg,
  stepHeadingTowards,
  trapezoidalApproachProfile,
  trapezoidalDepartProfile,
  trapezoidalStopToStopProfile,
} from "../src/core/path-kinematics";
import { TaxiwayNetwork } from "../src/core/taxiway-router";
import { LocalProjection } from "../src/core/projection";
import { SCENE_MAP } from "../src/scenes/registry";
import { AirportMapLayer, type AirportMapData } from "../src/renderer/airport-map-layer";
import { sampleTrackAt } from "../src/core/entities";
// @ts-ignore -- Pages Functions are plain JS
import { taxiingAtAirport } from "../functions/api/_gateboard.js";
// @ts-ignore -- Pages Functions are plain JS
import { parseIncheonTaxiing } from "../functions/api/_incheon_flights.js";

const ALL_11_AIRPORTS = [
  "incheon-airport",
  "san-francisco-airport",
  "london-heathrow",
  "dubai-airport",
  "tokyo-haneda",
  "paris-cdg",
  "frankfurt-airport",
  "new-york-jfk",
  "singapore-changi",
  "sao-paulo-gru",
  "istanbul-airport",
] as const;

describe("Shared C1-smooth path & velocity kinematics", () => {
  it("rounds a 90-degree bend with smooth heading progression (no instantaneous vertex snap)", () => {
    const path = compileSmoothPath([[0, 0], [0, -200], [200, -200]], 30, 8);
    expect(path.totalLenM).toBeGreaterThan(360);
    let maxStepDeg = 0;
    let prevHdg = sampleSmoothPath(path, 0, 14).headingDeg;
    for (let d = 5; d <= path.totalLenM; d += 5) {
      const h = sampleSmoothPath(path, d, 14).headingDeg;
      maxStepDeg = Math.max(maxStepDeg, Math.abs(shortestAngleDeltaDeg(prevHdg, h)));
      prevHdg = h;
    }
    // Straight north (0 deg) smoothly curves to east (90 deg) with < 16 deg per 5 m step
    expect(maxStepDeg).toBeLessThan(16);
    expect(Math.abs(shortestAngleDeltaDeg(sampleSmoothPath(path, 10, 14).headingDeg, 0))).toBeLessThan(2);
    expect(Math.abs(shortestAngleDeltaDeg(sampleSmoothPath(path, path.totalLenM - 10, 14).headingDeg, 90))).toBeLessThan(2);
  });

  it("keeps braking, departure, and stop-to-stop velocity profiles C1-continuous with zero speed lurch", () => {
    const checkSmooth = (fn: (u: number) => { pos: number; speedFactor: number }) => {
      let prevPos = -1;
      let prevVel = -1;
      const du = 0.01;
      for (let i = 0; i <= 100; i++) {
        const u = i * du;
        const cur = fn(u);
        expect(cur.pos).toBeGreaterThanOrEqual(prevPos - 1e-9);
        if (i > 0) {
          const numVel = (cur.pos - prevPos) / du;
          if (i > 1) expect(Math.abs(numVel - prevVel)).toBeLessThan(0.15);
          prevVel = numVel;
        }
        prevPos = cur.pos;
      }
      expect(fn(0).pos).toBeCloseTo(0, 6);
      expect(fn(1).pos).toBeCloseTo(1, 6);
    };
    checkSmooth((u) => trapezoidalApproachProfile(u, 0.30));
    checkSmooth((u) => trapezoidalDepartProfile(u, 0.30));
    checkSmooth((u) => trapezoidalStopToStopProfile(u, 0.14));
  });

  it("wraps bounded heading steering across 360/0 degrees cleanly", () => {
    expect(stepHeadingTowards(355, 5, 6)).toBeCloseTo(1, 5);
    expect(stepHeadingTowards(5, 355, 6)).toBeCloseTo(359, 5);
    expect(stepHeadingTowards(10, 15, 20)).toBeCloseTo(15, 5);
  });

  it("smooths maritime replay track headings around sharp channel bends", () => {
    const track: [number, number][] = [
      [129.04, 35.09],
      [129.04, 35.10],
      [129.055, 35.10],
    ];
    const beforeTurn = sampleTrackAt(track, 0.25)!;
    // Corner sits at 1113m / (1113m + 1368m) ≈ 0.449
    const midTurn = sampleTrackAt(track, 0.449)!;
    const afterTurn = sampleTrackAt(track, 0.75)!;
    expect(Math.abs(shortestAngleDeltaDeg(beforeTurn.heading, 0))).toBeLessThan(3);
    expect(midTurn.heading).toBeGreaterThan(10);
    expect(midTurn.heading).toBeLessThan(80);
    expect(Math.abs(shortestAngleDeltaDeg(afterTurn.heading, 90))).toBeLessThan(3);
  });
});

describe("OSM Taxiway A* Router & Ground ADS-B Snapper across all 11 global airports", () => {
  it("routes real gates to runways on every single one of the 11 global airports", () => {
    for (const scene of ALL_11_AIRPORTS) {
      const data = JSON.parse(
        readFileSync(new URL(`../public/scenes/${scene}/data/map-osm.json`, import.meta.url), "utf8")
      ) as AirportMapData;
      const projection = new LocalProjection(SCENE_MAP[scene].bbox);
      const layer = new AirportMapLayer(data, projection);
      const net = new TaxiwayNetwork(data.layers.taxiways ?? [], data.layers.runways ?? [], projection);
      const anchors = [...layer.standAnchors().entries()];
      expect(net.nodes.length, `${scene} taxiway nodes`).toBeGreaterThan(20);
      expect(anchors.length, `${scene} stand anchors`).toBeGreaterThan(20);

      let routed = 0;
      for (const [gateKey, st] of anchors.slice(0, 15)) {
        const p = net.routeGateToRunway(gateKey, st.x, st.y, st.headingRad, "outbound");
        if (p && p.totalLenM >= 180) routed++;
      }
      expect(routed, `${scene} routed gates out of 15`).toBeGreaterThanOrEqual(8);
    }
  }, 30_000);

  it("snaps ground ADS-B aircraft onto taxiway centerlines around corners instead of cutting grass", () => {
    const proj = new LocalProjection({ minLat: 37.44, maxLat: 37.48, minLon: 126.42, maxLon: 126.46 });
    const p0 = proj.worldToLonLat(0, 0);
    const p1 = proj.worldToLonLat(0, -100);
    const p2 = proj.worldToLonLat(100, -100);
    const net = new TaxiwayNetwork([{ pts: [[p0.lon, p0.lat], [p1.lon, p1.lat], [p2.lon, p2.lat]] }], [], proj);

    // Aircraft 8 m off centerline heading north near the bend
    const res = net.snapGroundMotion(8, -20, 0, 10, 0.5);
    expect(res.snapped).toBe(true);
    expect(Math.abs(res.x)).toBeLessThan(8); // pulled toward x=0 centerline
    expect(res.y).toBeLessThan(-20); // advanced north
  });
});

describe("Real schedule/event-driven taxiing extraction ($0 extra API cost)", () => {
  const NOW = Date.parse("2026-12-07T05:15:00Z"); // 14:15 KST
  const iso = (minOffset: number) => new Date(NOW + minOffset * 60000).toISOString();

  it("extracts active FlightAware outbound (actualOut without actualOff) and inbound (actualOn without actualIn) taxi flights", () => {
    const legs = [
      { _boardDirection: "departure", _ident: "KAL707", flightNumber: "KE707", operator: "KE", registration: "HL8208", aircraftType: "B77W", terminalOrigin: "2", gateOrigin: "247", actualOut: iso(-5), _actualOff: null, status: "Taxiing" },
      { _boardDirection: "departure", _ident: "KAL081", flightNumber: "KE81", gateOrigin: "241", actualOut: iso(-12), _actualOff: iso(-2) }, // already airborne -> exclude
      { _boardDirection: "arrival", _ident: "AFR264", flightNumber: "AF264", operator: "AF", registration: "F-GSQD", aircraftType: "B77W", terminalDestination: "2", gateDestination: "261", _actualOn: iso(-4), actualIn: null, status: "Landed" },
      { _boardDirection: "arrival", _ident: "CES268", flightNumber: "MU268", gateDestination: "126", _actualOn: iso(-15), actualIn: iso(-5) }, // already at gate -> exclude
    ];
    const taxi = taxiingAtAirport(legs, NOW);
    expect(taxi.map((t: { ident: string; direction: string; gate: string }) => `${t.ident}:${t.direction}@${t.gate}`)).toEqual([
      "AFR264:inbound@261",
      "KAL707:outbound@247",
    ]);
  });

  it("extracts real Incheon IIAC outbound (Departure <= 11 min) and inbound (Landing) taxiing flights", () => {
    const depItems = [
      { flightId: "KE643", airline: "KOREAN AIRLINES", airportCode: "SIN", terminalId: "P03", gatenumber: "248", remark: "Departure", scheduleDateTime: "1410", estimatedDateTime: "1410", codeshare: "Master" },
      { flightId: "DL9001", airline: "DELTA", airportCode: "SIN", terminalId: "P03", gatenumber: "248", remark: "Departure", scheduleDateTime: "1410", estimatedDateTime: "1410", codeshare: "Slave" },
      { flightId: "KE001", airline: "KOREAN AIRLINES", airportCode: "LAX", terminalId: "P03", gatenumber: "250", remark: "Departure", scheduleDateTime: "1300", estimatedDateTime: "1300", codeshare: "Master" }, // > 11 min ago -> exclude
    ];
    const arrItems = [
      { flightId: "CZ313", airline: "CHINA SOUTHERN", airportCode: "PVG", terminalId: "P02", gatenumber: "124", remark: "Landing", scheduleDateTime: "1414", estimatedDateTime: "1414", codeshare: "Master" },
    ];
    const taxi = parseIncheonTaxiing(depItems, arrItems, NOW);
    expect(taxi.map((t: { ident: string; direction: string; gate: string }) => `${t.ident}:${t.direction}@${t.gate}`)).toEqual([
      "KAL643:outbound@248",
      "CSN313:inbound@124",
    ]);
  });
});
