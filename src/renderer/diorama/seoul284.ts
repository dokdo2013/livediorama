/**
 * Placement record for the Culture Station Seoul 284 landmark (구 서울역사, 1925).
 *
 * Sources and every remaining uncertainty are written down in
 * docs/fidelity/seoul-station.md. The footprint is the OpenStreetMap outline
 * (way 759569673, name "문화역서울284", building:levels=3), which is mapped data,
 * not a survey. The mesh itself is built by tools/models/seoul284.py with the
 * same local axes as this record:
 *   +X = long axis of the building (bearing about 359.6 deg, i.e. north)
 *   +Y = left of +X, toward the old platform side (west)
 *   -Y = toward Seoul Station square (east), where the entrance pavilion projects
 */

/** Model file exported into public/models by tools/models/seoul284.py. */
export const SEOUL284_MODEL = "landmark-seoul284";

export interface LandmarkPlacement {
  /** Model origin in the scene's geographic coordinates (mean of the footprint vertices). */
  anchor: { lon: number; lat: number };
  /** Unit vector of the model's +X axis in the scene's ground axes (x east, y south). */
  axis: { east: number; south: number };
  /** Overall height of the baked mesh in meters (approximate, see the fidelity note). */
  height: number;
}

export const SEOUL284: LandmarkPlacement = {
  anchor: { lon: 126.971639, lat: 37.555877 },
  axis: { east: -0.006457673349044196, south: -0.9999791490100767 },
  height: 27.2,
};

/** Names the OSM outline of the old station carries ("Culture Station Seoul 284" in the scene file). */
const SEOUL284_NAMES = new Set([
  "Culture Station Seoul 284",
  "문화역서울284",
  "문화역서울 284",
  "구 서울역사",
  "구서울역사",
]);

/** True when this OSM building is the old station the landmark mesh replaces. */
export function isSeoul284Footprint(building: { name?: string; nameKo?: string }): boolean {
  return SEOUL284_NAMES.has((building.name ?? "").trim()) || SEOUL284_NAMES.has((building.nameKo ?? "").trim());
}
