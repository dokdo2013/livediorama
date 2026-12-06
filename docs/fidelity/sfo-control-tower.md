# SFO control tower, 2026-12-07

## Evidence

- Airport owner: https://www.flysfo.com/ATCT . Opened October 2016, 221 ft tall, between terminals 1 and 2. Curved metal panels and LED-backlit glass waterfall rising 147 ft. The old scene coordinate was instead over the central parking garage.
- Facade consultant: https://front.global/project/sfo-control-tower/ . Describes curved aluminium panels, vertical glass with soft blue illumination and the narrow T1/T2 connector site. Images inspected: `SFO-tower_MartinRiese_12005_00_N8_CC_WEB.jpg` and `SFO-tower_Lunghi_16_WEB-534x800.jpg` under its WordPress uploads (2016/07 and 2016/03 respectively).
- Architect project: https://populous.com/projects/san-francisco-international-airport-control-tower-replacement . 2016, 220 feet, between T1 and T2 (rounding differs from the owner's 221).
- Google satellite + named place: https://www.google.com/maps/place/SFO+Airport+Control+Tower/@37.6160311,-122.3851441,785m/data=!3m1!1e3!4m6!3m5!1s0x808f77b307fe2221:0xdf9b5e4ee69d9c74!8m2!3d37.6160311!4d-122.3838566 . Read the place-coordinate URL and inspected satellite screenshot. Pin is on the east side of the terminal loop, at the T1/T2 connector, not the central garage.

## Changes

- Coordinates now come from OSM itself: way `building:part`, `aeroway=tower`, name "San Francisco International Airport Control Tower", `height=67.36`, `min_height=60`, centroid 37.6158972, -122.383802 (read from `api.openstreetmap.org/api/0.6/map` on 2026-12-07). The Google place pin 37.6160311, -122.3838566 is about 15 m north and was only used as a cross-check. Neither is a surveyed foundation coordinate; the mapped cab footprint is the best evidence available.
- The previous coordinate 37.6164, -122.3868 sat on the Domestic Garage about 262 m west/northwest, which is the error this fixes.
- Blender source `tools/models/landmarks.py`, built with Blender 5.3 through `build_all.py -- landmarks`. LDM has 1,916 triangles, about 57KB. The flared silver shaft has a 24m upper extent, narrow 11m foot, panel seams, blue vertical ribbon, smaller setback glazed cab and antenna cluster, overall 67.36m (221ft).
- Geometry and orientation are **photo-derived approximations**. In particular shaft widths/depths, cab offsets, antenna layout and west-facing waterfall are not construction measurements. The two unequal curving wings, roof slits, exact double curvature and base connector podium are not faithfully reconstructed. Existing OSM terminal buildings remain the base context. Do not call this survey-grade or a finished exact replica.
- Removed the generic spinning green/white beacon from this SFO tower: the cited photos establish a blue waterfall, not that generic saucer/beacon assembly. Other airports retain their prior renderer.
- Uses existing WebGL sprite baker and static block layer. Loading-ready state joins the static key so the initial fallback is replaced once the LDM arrives. Optional `shadow:false` avoids the vehicle baker's fixed-direction shadow; the existing sun-derived static shadow remains. Default vehicle shadow behavior unchanged.

## Verification and remaining checks

- Workbench strict typecheck, all 80 tests (including two new tower tests), production build passed. First `npm ci` attempt failed because this repository has no lockfile; used `npm install` in isolated workbench instead, without adding a lockfile to the clone.
- Photo and satellite read via an image-capable reviewer. No before/after preview screenshot or measured scene FPS yet. Parent task must inspect PR preview near `?scene=san-francisco-airport&theme=day&wx=CLR&at=-122.3838566,37.6160311,2.5`, including night, rotation, fallback replacement, podium intersection and depth ordering before claiming visual completion. Runtime sprite bake and static invalidation have type/test coverage, not browser integration proof.
