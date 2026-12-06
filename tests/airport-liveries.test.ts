import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { AIRLINE_LIVERIES, AIRPORT_LIVERY_PROFILES, SCENE_LIVERY_PROFILES, identifyAirline, standLivery } from "../src/renderer/diorama/airline-liveries";
import { getAirlineLivery } from "../src/renderer/aircraft-sprites";
import { parseLdm } from "../src/renderer/models/ldm";

describe("airport-specific stylised liveries", () => {
  for (const [scene, profile] of Object.entries(SCENE_LIVERY_PROFILES)) {
    it(`${scene} uses its own ${profile} fleet`, () => {
      const map = JSON.parse(fs.readFileSync(`public/scenes/${scene}/data/map-osm.json`, "utf8"));
      if (map.liveryProfile) expect(map.liveryProfile).toBe(profile);
      const expected = AIRPORT_LIVERY_PROFILES[profile].map(id => AIRLINE_LIVERIES[id]);
      for (const seed of [0, .17, .49, .75, .999, 1]) expect(expected).toContain(standLivery(profile, seed));
      expect(expected.every(l => l.pattern > 0)).toBe(true);
    });
  }
  it("uses hub identities rather than measured market-share claims", () => {
    expect(AIRPORT_LIVERY_PROFILES.hnd).toEqual(["JL", "NH"]);
    expect(AIRPORT_LIVERY_PROFILES.jfk).toEqual(["DL", "B6", "AA"]);
    expect(AIRPORT_LIVERY_PROFILES.cdg).toEqual(["AF"]);
    expect(AIRPORT_LIVERY_PROFILES.fra).toEqual(["LH", "LH_CLASSIC"]);
    expect(AIRPORT_LIVERY_PROFILES.dxb).toEqual(["EK"]);
    expect(AIRPORT_LIVERY_PROFILES.lhr).toEqual(["BA"]);
  });
  for (const [cs, id] of Object.entries({KAL1:"KE", AAR1:"OZ", UAE1:"EK", BAW1:"BA", JAL1:"JL", ANA1:"NH", AFR1:"AF", DLH1:"LH", DAL1:"DL", JBU1:"B6", AAL1:"AA", UAL1:"UA"} as const)) {
    it(`live ${cs} shares the parked ${id} identity`, () => {
      expect(identifyAirline(cs)).toBe(id);
      expect(getAirlineLivery(cs, "")).toBe(AIRLINE_LIVERIES[id]);
      expect(getAirlineLivery(cs.toLowerCase(), "")).toBe(AIRLINE_LIVERIES[id]);
    });
  }
  it("does not misidentify names containing ana", () => {
    expect(identifyAirline("XXX1", "Ryanair")).toBeUndefined();
    expect(identifyAirline("", "All Nippon Airways")).toBe("NH");
    expect(getAirlineLivery("XXX1", "Ryanair").pattern).toBeUndefined();
  });
  it("uses current KE navy Taegeuk and JAL white background, current/legacy LH", () => {
    expect(AIRLINE_LIVERIES.KE.tail).toBe(AIRLINE_LIVERIES.KE.fuselage);
    expect(AIRLINE_LIVERIES.JL.tail).toBe("#FFFFFF");
    expect(AIRLINE_LIVERIES.LH.tailAccent).toBe("#FFFFFF");
    expect(AIRLINE_LIVERIES.LH_CLASSIC.tailAccent).toBe("#FFAD00");
  });
  it("existing airframes expose physical fins for direction-aware baking without enlargement", () => {
    for (const name of ["aircraft-a321", "aircraft-b77w", "aircraft-a388", "aircraft-b738", "aircraft-a359", "aircraft-b789", "aircraft-b748", "aircraft-a333"]) {
      const bytes = fs.readFileSync(`public/models/${name}.ldm`);
      const model = parseLdm(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      const slots = model.slots.map((s, i) => ["tail", "tailAccent"].includes(s.name) ? i : -1).filter(i => i >= 0);
      expect(slots).toHaveLength(2);
      const fin = Array.from({length: model.vertexCount}, (_, i) => i).filter(i => slots.includes(model.vertices[i*10+9]));
      expect(fin.length).toBeGreaterThan(12);
      const view = new DataView(model.vertices.buffer, model.vertices.byteOffset, model.vertices.byteLength);
      const zs = fin.map(i => view.getInt16(i*10+4, true));
      expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(1000);
    }
  });
});
