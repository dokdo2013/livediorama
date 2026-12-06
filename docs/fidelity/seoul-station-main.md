# Seoul Station modern building: missing footprint recovery

## Sources inspected (2026-12-07 KST)

- KORAIL official station page: https://www.korail.com/ticket/train/stationGuide/station/view?stationSeq=10279273
- Official facade photo: https://www.korail.com/file/cubedata/COMMON/station/f2026071328fG.png
- OSM API bounding response: https://api.openstreetmap.org/api/0.6/map?bbox=126.9685,37.5528,126.9730,37.5565
- OSM building relation: https://www.openstreetmap.org/relation/7307085 (version 23, 2026-03-15). Evidence subset, without contributor account metadata: `tests/fixtures/seoul-station-building.osm`.
- Outer ways: 170403784 (south retail block), 331947843 (main hall crossing tracks), 331969674 (north retail block). These are **three disjoint closed outer rings**, not one rectangle. The main concourse ring covers 126.9707,37.5547.

## Diagnosis and correction

The Seoul-specific importer collected nodes and ways only, then required a `building` tag on each way. All three outer member ways are untagged. The `building=train_station`, `building:levels=6`, `layer=5` tags live on the multipolygon relation, so the entire modern station disappeared, although a label remained.

Recover the relation's actual three rings with full source coordinate precision. Do not fill the gaps between them or alter Culture Station 284. Store the OSM floor count, **not a fabricated measured height**. The existing renderer estimates 21.8 m from six floors (6 × 3.3 + 2). This is a uniform massing approximation, not a verified hall ridge or eaves height. OSM's layer=5 means relative stacking order, not five metres or five floors.

No renderer changes are necessary for this footprint repair: UrbanMapLayer draws rail and platforms in the ground pass, buildings in the transparent blocks pass above trains, with StaticLayerCache retaining the baked result. Thus rails and trains no longer show through the hall roof. This is coarse occlusion, not a modeled open undercroft or platform stair system.

`fetch_seoul_station_osm.py` now retains relations and recovers the same station rings on rebuild. `scripts/osm_station_buildings.py input.osm` can repeat the repair from the bundled evidence subset without network access. The parser rejects missing nodes, unclosed rings, and unsupported holes rather than inventing edges.

## Visual evidence and remaining gaps

Official photo visibly confirms turquoise curtain-wall glazing, mullions, broad cantilevered roof, curved east facade, and light-grey upper panel mass. It does **not** supply surveyed elevations or roof plan. No bespoke roof/facade model has been invented in this patch. Existing generic flat roofs/walls remain a significant fidelity gap.

Ego Google Maps satellite URL resolved to a dark vector map, not satellite imagery; no roof measurement was inferred. The streetview URL resolved to a **November 2016 user panorama**, not a current survey; excluded as present-day evidence. Local research captures: `/private/tmp/seoul-main-official.png`, `/private/tmp/seoul-main-satellite-final.png`, `/private/tmp/seoul-main-streetview-final.png`.

Baseline parent capture score was 3/10. This patch has no preview deployment or after-image score yet. Do not mark Seoul Station complete: exact roof profile, differentiated retail/concourse elevations, glazing/entrance canopy, pedestrian stair connections, and visual reinspection remain.

## Verification

Final workbench `hana-1df45586-e036-460b-bb82-5250d98c3e21`: strict TypeScript check passed; Vitest 99/99 passed; Vite build passed; Python relation parser 5/5 passed, including exact reproduction of bundled geometry from the source fixture. Geometry tests verify the actual hall centre is covered, all three separate rings survive, the north gap stays unfilled, and Culture Station 284 remains outside the repaired massing. Full PR CI and deployed visual verification belong to parent integration.

## PR13 preview review and roof ordering (2026-12-07)

- Image review of pr-13 (wide/main/night vs before): concourse mass now visible, overall 3 -> 4, station 2 -> 4. Defects: platform canopies, platform number badges and surface trains were painted over the concourse roof (they draw after the building layer), and at night the hall roof read as a bright translucent sheet.
- Fix: buildings that span surface tracks or platforms (`overTrackBuildings`, densified track samples, decided once in the constructor) move to a third cached static layer painted after trains, canopies and signals. Other buildings keep the existing block layer; no per-frame geometry. In Seoul only the three relation 7307085 rings qualify (test).
- Walls of over-track halls use a teal curtain-wall tone from the Korail photo; roof no longer brightened at night. Height remains the 6-level estimate; roof plan and facade bays are still not reconstructed.

- PR13 preview review 2 (roof pass): canopies, platform badges and train bodies no longer bleed over the concourse roof; night over-brightness gone; station 2 -> 5, scene 4. New issue found: train labels were clipped where the roof covered them.
- Fix: when the scene has over-track roofs, corridor bodies are drawn without labels, roofs are painted, then only labels are drawn in a second labels-only pass. Buildings and hit targets are unchanged; no per-frame geometry added.
- Unconfirmed from review: a few unrelated building labels appeared missing in the second capture. Re-checked on a fresh screenshot before claiming a regression.
