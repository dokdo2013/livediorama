import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AviationEntityStore } from "../src/core/aviation-entities";
import { CorridorEntityStore } from "../src/core/corridor-entities";
import { VesselStore } from "../src/core/entities";
import { LocalProjection } from "../src/core/projection";
import { TimeEngine } from "../src/core/time-engine";
import { LIVE_RAIL_COVERAGE, LIVE_RAIL_SCENES } from "../src/adapters/live-rail";
import { NO_PUBLIC_AIS_COVERAGE, SPARSE_PUBLIC_AIS_COVERAGE } from "../src/adapters/openwaters-ais";
import { en } from "../src/i18n/en";
import { ko } from "../src/i18n/ko";
import { INCHEON_AIRPORT_SCENE, BUSAN_NEW_PORT_SCENE, SEOUL_STATION_SCENE } from "../src/scenes/registry";
import { provenanceOf } from "../src/types/diorama";

const SCENES_DIR = path.resolve(process.cwd(), "public", "scenes");

function sceneFiles(name: string): Array<[string, Record<string, unknown>]> {
  return fs
    .readdirSync(SCENES_DIR)
    .map((scene) => [scene, path.join(SCENES_DIR, scene, "data", name)] as const)
    .filter(([, p]) => fs.existsSync(p))
    .map(([scene, p]) => [scene, JSON.parse(fs.readFileSync(p, "utf8")) as Record<string, unknown>]);
}

describe("Bundled samples carry no invented identifiers (docs/data-provenance.md)", () => {
  it("simulated flights have no callsign, airline, route or identifier-like id", () => {
    for (const [scene, d] of sceneFiles("sample-flights.json")) {
      for (const f of (d.flights as Array<Record<string, unknown>>) ?? []) {
        expect(f.callsign, scene).toBeUndefined();
        expect(f.airline, scene).toBeUndefined();
        expect(f.route, scene).toBeUndefined();
        expect(String(f.id)).toMatch(new RegExp(`^${scene}-sim-\\d+$`));
      }
    }
  });

  it("simulated trains and coaches have no service numbers and are marked simulated", () => {
    for (const file of ["sample-trains.json", "sample-buses.json"]) {
      for (const [scene, d] of sceneFiles(file)) {
        const list = ((d.trains ?? d.buses) as Array<Record<string, unknown>>) ?? [];
        expect(list.length, scene).toBeGreaterThan(0);
        for (const v of list) {
          expect(v.source, scene).toBe("simulated");
          expect(v.trainNumber, scene).toBeUndefined();
          expect(String(v.name), scene).not.toContain("#");
          expect(String(v.nameKo ?? ""), scene).not.toContain("#");
          expect(String(v.id)).toMatch(new RegExp(`^${scene}-sim-\\d+$`));
        }
      }
    }
  });

  it("ports without public AIS coverage bundle no ships at all", () => {
    for (const id of NO_PUBLIC_AIS_COVERAGE) {
      const d = JSON.parse(fs.readFileSync(path.join(SCENES_DIR, id, "data", "sample-replay.json"), "utf8"));
      expect(d.vessels, id).toEqual([]);
    }
  });

  it("sparse-AIS ports are distinct from no-coverage ports and say why the count is low (no recorded fill-in)", () => {
    expect(SPARSE_PUBLIC_AIS_COVERAGE.has("busan-new-port")).toBe(true);
    for (const id of SPARSE_PUBLIC_AIS_COVERAGE) expect(NO_PUBLIC_AIS_COVERAGE.has(id), id).toBe(false);
    expect(ko.provNoAisSparseDetail).toContain("녹화 선박으로 채우지 않음");
    expect(en.provNoAisSparseDetail).toContain("not filled with recorded ships");
    expect(ko.provLiveAisSparseDetail).toContain("{n}");
  });

  it("an empty layer is labelled NO LIVE DATA, never the airport gate fallback", () => {
    expect(en.modeNoLiveBadge).toBe("NO LIVE DATA");
    expect(ko.modeNoLiveBadge).toBe("실시간 없음");
    expect(ko.modeNoLiveBadge).not.toBe(ko.modeFallbackBadge);
  });

  it("recorded AIS snapshots contain only real, unique MMSIs", () => {
    for (const [scene, d] of sceneFiles("sample-replay.json")) {
      const vessels = (d.vessels as Array<Record<string, unknown>>) ?? [];
      const mmsis = vessels.map((v) => Number(v.mmsi));
      expect(new Set(mmsis).size, scene).toBe(mmsis.length);
      for (const v of vessels) {
        const mmsi = Number(v.mmsi);
        expect(String(v.id), scene).toBe(String(mmsi));
        expect(mmsi >= 350000000 && mmsi < 351000000, `${scene} placeholder MMSI ${mmsi}`).toBe(false);
        expect(mmsi, scene).toBeGreaterThan(0);
      }
    }
  });
});

describe("Live data is never mixed with simulated or recorded entities", () => {
  const wps: [number, number, number][] = [
    [126.46, 37.43, 400],
    [126.44, 37.46, 0],
    [126.42, 37.49, 0],
  ];
  const seed = { id: "s1", aircraftType: "A359", runway: "34R", mode: "arrival" as const, phaseOffset: 0.1, speedKt: 148, waypoints: wps };

  it("airport: simulated runway pattern only without live aircraft", () => {
    const store = new AviationEntityStore(new LocalProjection(INCHEON_AIRPORT_SCENE.bbox));
    const te = new TimeEngine();
    te.setMode("live");
    store.setSampleFlights([seed]);
    expect(store.update(te)).toHaveLength(0); // feed not answered yet: nothing invented

    store.simulatedFallback = true; // feed empty or down
    const sim = store.update(te);
    expect(sim).toHaveLength(1);
    expect(sim[0].source).toBe("simulated");
    expect(sim[0].callsign).toBe("");
    expect(sim[0].icao24).toBe("");

    store.ingestLiveAircraft([
      {
        id: "71be01", icao24: "71be01", callsign: "KAL081", aircraftType: "B77W", lon: 126.445, lat: 37.458,
        altitudeM: 320, speedKt: 155, speedMps: 79.7, heading: 332, verticalRateFpm: -750, onGround: false, source: "adsb",
      },
    ]);
    const live = store.update(te);
    expect(live.map((a) => a.source)).toEqual(["adsb"]);
  });

  it("port: recorded snapshot only while no live vessel is tracked", () => {
    const store = new VesselStore(new LocalProjection(BUSAN_NEW_PORT_SCENE.bbox));
    const te = new TimeEngine();
    te.setMode("live");
    const rec = {
      id: "441163000", mmsi: 441163000, name: "SEONG HEE", flag: "KR", shipType: 60, length: 152, beam: 25,
      destination: "KRPUS", navStatus: 0, lon: 128.80, lat: 35.03, sog: 0, cog: 0, heading: 0, seen: null,
    };
    store.setReplayDataset([rec]);
    expect(store.update(0.1, te)).toHaveLength(0);
    store.recordedFallback = true;
    const shown = store.update(0.1, te);
    expect(shown).toHaveLength(1);
    expect(provenanceOf(shown[0].source)).toBe("recorded");

    store.ingestLiveSnapshot([{ ...rec, id: "538009876", mmsi: 538009876, name: "CORCOVADO", sog: 12 }]);
    const live = store.update(0.1, te);
    expect(live.map((v) => v.name)).toEqual(["CORCOVADO"]);
  });

  it("rail: covered lines show live trains only; uncovered lines keep a labelled simulation", () => {
    const store = new CorridorEntityStore(new LocalProjection(SEOUL_STATION_SCENE.bbox));
    const te = new TimeEngine();
    te.setMode("live");
    const track: [number, number][] = [
      [126.971, 37.543],
      [126.9708, 37.5547],
      [126.9704, 37.562],
    ];
    const base = { domain: "rail" as const, speedMps: 20, source: "simulated", stopRatio: 0.45, phaseOffset: 0.1, track };
    // Tokyo: ODPT covers the Marunouchi Line only; JR lines have no open feed and stay simulated.
    store.setLiveCoverage(LIVE_RAIL_COVERAGE["tokyo-station"] ?? []);
    store.setSeeds([
      { ...base, id: "a", name: "Marunouchi Line", lineCode: "Marunouchi Line" },
      { ...base, id: "b", name: "Marunouchi Line", lineCode: "Marunouchi Line" },
      { ...base, id: "c", name: "Yamanote Line", lineCode: "Yamanote Line" },
    ]);
    // Feed not delivering: everything is simulated.
    expect(store.update(te).every((v) => v.source === "simulated")).toBe(true);

    const matched = store.ingestLiveTrains(
      [
        { id: "odpt-1", lineCode: "Marunouchi", name: "Tokyo Metro Marunouchi #1", destination: "Ikebukuro", platform: "Tokyo", etaSec: 60, delayMin: 0, source: "gtfs_rt" },
        { id: "odpt-2", lineCode: "Ginza", name: "Tokyo Metro Ginza #2", destination: "Shibuya", platform: "Ginza", etaSec: 60, delayMin: 0, source: "gtfs_rt" },
      ],
      "ODPT Tokyo Open Data (Live)"
    );
    expect(matched).toBe(1); // the Ginza train has no corridor: not drawn on another line
    const list = store.update(te);
    const bySource = list.map((v) => `${v.lineCode}:${v.source}`).sort();
    // Second Marunouchi corridor is hidden (covered line, feed live), Yamanote stays simulated.
    expect(bySource).toEqual(["Marunouchi Line:gtfs_rt", "Yamanote Line:simulated"]);

    store.markLiveFeedDown();
    expect(store.update(te).every((v) => v.source === "simulated")).toBe(true);

    // An empty answer keeps the provider so the HUD can say why (e.g. key pending), and stays simulated.
    expect(store.ingestLiveTrains([], "ODPT Tokyo (key pending)")).toBe(0);
    expect(store.liveProvider).toBe("ODPT Tokyo (key pending)");
    expect(store.liveFeedActive).toBe(false);
    expect(store.update(te).every((v) => v.source === "simulated")).toBe(true);
  });

  it("rail: official timetable trains are labelled as timetable and only use their own line", () => {
    const store = new CorridorEntityStore(new LocalProjection(SEOUL_STATION_SCENE.bbox));
    const te = new TimeEngine();
    te.setMode("live");
    const track: [number, number][] = [
      [126.971, 37.543],
      [126.9708, 37.5547],
      [126.9704, 37.562],
    ];
    const base = { domain: "rail" as const, speedMps: 20, source: "simulated", stopRatio: 0.45, phaseOffset: 0.1, track };
    store.setLiveCoverage(LIVE_RAIL_COVERAGE["seoul-station"] ?? []);
    store.setSeeds([
      { ...base, id: "ktx", name: "KTX", lineCode: "KTX" },
      { ...base, id: "eum", name: "KTX-Eum", lineCode: "KTX-Eum" },
      { ...base, id: "l1", name: "Line 1", lineCode: "Line 1" },
    ]);
    const tt = (id: string, lineCode: string) => ({
      id,
      lineCode,
      name: `${lineCode} ${id}`,
      destination: "Busan",
      platform: "Seoul (departure)",
      etaSec: 120,
      delayMin: 0,
      source: "official_timetable" as const,
      provider: "KORAIL official timetable (MOLIT TAGO train info)",
      strictLine: true,
    });
    const matched = store.ingestLiveTrains(
      [
        tt("korail-dep-1", "KTX"),
        // A second KTX finds no free KTX corridor; strictLine keeps it off the KTX-Eum (Gangneung) track.
        tt("korail-dep-3", "KTX"),
        { id: "seoul-1001-1", lineCode: "Line 1", name: "Line 1 #1", destination: "Incheon", platform: "up", etaSec: 60, delayMin: 0, source: "gtfs_rt" },
      ],
      "Seoul Open Data Plaza (Live Subway)"
    );
    expect(matched).toBe(2);
    const list = store.update(te);
    expect(list.map((v) => `${v.lineCode}:${v.source}`).sort()).toEqual(["KTX:rail_timetable", "Line 1:gtfs_rt"]);
    const ktx = list.find((v) => v.lineCode === "KTX");
    expect(provenanceOf(ktx?.source as never)).toBe("timetable");
    expect(ktx?.provider).toBe("KORAIL official timetable (MOLIT TAGO train info)");
    expect(provenanceOf("rail_timetable")).toBe("timetable");
  });

  it("every live rail scene declares its line coverage", () => {
    for (const id of LIVE_RAIL_SCENES) expect(LIVE_RAIL_COVERAGE[id], id).toBeDefined();
  });
});
