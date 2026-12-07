import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { parseLdm } from "../src/renderer/models/ldm";
import { URBAN_LANDMARK_MESHES, landmarkMeshesFor } from "../src/renderer/diorama/urban-landmarks";
import { UrbanMapLayer, type UrbanMapData } from "../src/renderer/urban-map-layer";
import { levelsOnLoad } from "../src/renderer/diorama/levels";
import { NEW_YORK_GCT_SCENE, LONDON_ST_PANCRAS_SCENE } from "../src/scenes/registry";

const maps = new Map<string, UrbanMapData>();
function mapOf(scene: string): UrbanMapData {
  if (!maps.has(scene)) {
    maps.set(scene, JSON.parse(fs.readFileSync(`public/scenes/${scene}/data/map-osm.json`, "utf8")) as UrbanMapData);
  }
  return maps.get(scene)!;
}

/** Unique vertices of an outline (closing vertex and repeats dropped), as the model scripts use. */
function unique(pts: readonly [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.abs(p[0] - q[0]) > 1e-9 || Math.abs(p[1] - q[1]) > 1e-9) out.push([p[0], p[1]]);
  }
  if (out.length > 1 && Math.abs(out[0][0] - out[out.length - 1][0]) < 1e-9 && Math.abs(out[0][1] - out[out.length - 1][1]) < 1e-9) {
    out.pop();
  }
  return out;
}

function loadModel(name: string) {
  const bytes = fs.readFileSync(`public/models/${name}.ldm`);
  return { model: parseLdm(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), size: bytes.byteLength };
}

describe("baked urban landmarks", () => {
  for (const mesh of URBAN_LANDMARK_MESHES) {
    describe(mesh.model, () => {
      const map = mapOf(mesh.scene);
      const outlines = (map.layers.buildings ?? []).filter((b) => mesh.matches(b));

      it("replaces exactly one mapped outline", () => {
        expect(outlines).toHaveLength(1);
      });

      it("is anchored on the vertex mean of that outline", () => {
        const projection = new LocalProjection(map.bbox);
        const ring = unique(outlines[0].pts).map(([lon, lat]) => projection.lonLatToWorld(lon, lat));
        const cx = ring.reduce((a, p) => a + p.x, 0) / ring.length;
        const cy = ring.reduce((a, p) => a + p.y, 0) / ring.length;
        const anchor = projection.lonLatToWorld(mesh.anchor.lon, mesh.anchor.lat);
        expect(Math.hypot(anchor.x - cx, anchor.y - cy)).toBeLessThan(0.5);
        expect(Math.hypot(mesh.axis.east, mesh.axis.south)).toBeCloseTo(1, 3);
      });

      it("ships a compact mesh that stands on the ground inside the outline", () => {
        const { model, size } = loadModel(mesh.model);
        expect(model.name).toBe(mesh.model);
        expect(model.min[2]).toBeCloseTo(0, 3);
        expect(Math.abs(model.height - mesh.height)).toBeLessThan(0.6);
        if (mesh.scene !== "seoul-station") expect(size).toBeLessThan(70 * 1024);
        // The outline in the model's own axes (+X = axis, +Y = left of it); the mesh must not leave it.
        const projection = new LocalProjection(map.bbox);
        const o = projection.lonLatToWorld(mesh.anchor.lon, mesh.anchor.lat);
        const ex = mesh.axis.east;
        const sy = mesh.axis.south;
        const local = unique(outlines[0].pts).map(([lon, lat]) => {
          const p = projection.lonLatToWorld(lon, lat);
          const dx = p.x - o.x;
          const dy = p.y - o.y;
          // Ground axes x east, y south; +Y is left of +X seen from above.
          return [dx * ex + dy * sy, dx * sy - dy * ex] as [number, number];
        });
        // Seoul 284's entrance steps stand about 2 m proud of the mapped vestibule face.
        const slack = mesh.scene === "seoul-station" ? 2.5 : 1.5;
        const xs = local.map((p) => p[0]);
        const ys = local.map((p) => p[1]);
        expect(model.min[0]).toBeGreaterThan(Math.min(...xs) - slack);
        expect(model.max[0]).toBeLessThan(Math.max(...xs) + slack);
        expect(model.min[1]).toBeGreaterThan(Math.min(...ys) - slack);
        expect(model.max[1]).toBeLessThan(Math.max(...ys) + slack);
      });

      if (mesh.seeThrough) {
        it("has translucent roof glazing so trains under it stay visible", () => {
          expect(loadModel(mesh.model).model.slots.some((s) => s.kind === "clear")).toBe(true);
        });
      }
    });
  }

  it("hides the building:part volumes mapped inside a replaced outline", () => {
    const map = mapOf("london-st-pancras");
    const layer = new UrbanMapLayer(map, new LocalProjection(map.bbox));
    const internals = layer as unknown as { buildings: { name: string; mesh?: unknown; hiddenBy?: { model: string } }[] };
    const shop = internals.buildings.find((b) => b.name === "The Parcel Yard");
    expect(shop?.hiddenBy?.model).toBe("landmark-ldn-kings-cross");
    const replaced = internals.buildings.filter((b) => b.mesh);
    expect(replaced).toHaveLength(landmarkMeshesFor("london-st-pancras").length);
    // A neighbour outside every outline stays drawn.
    expect(internals.buildings.find((b) => b.name === "Great Northern Hotel")?.hiddenBy).toBeUndefined();
  });
});

describe("station levels on load", () => {
  it("opens the Grand Central levels preview by default, every track there being underground", () => {
    expect(NEW_YORK_GCT_SCENE.stationLevels?.openOnLoad).toBe(true);
    expect(LONDON_ST_PANCRAS_SCENE.stationLevels?.openOnLoad).toBeFalsy();
    expect(levelsOnLoad(true, "")).toBe(true);
    expect(levelsOnLoad(true, "?levels=0")).toBe(false);
    expect(levelsOnLoad(undefined, "?scene=x&levels=1")).toBe(true);
    expect(levelsOnLoad(undefined, "")).toBe(false);
  });

  it("has no surface tracks in the Grand Central map", () => {
    expect(mapOf("new-york-gct").layers.surfaceTracks ?? []).toHaveLength(0);
  });
});
