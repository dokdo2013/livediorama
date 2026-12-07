# Tokyo Station (tokyo-station): Marunouchi building, viaduct, Imperial Palace moats, 2026-12-07

## Evidence

- Marunouchi building: OSM relation 4856156 (`building=train_station`, `building:levels=4`,
  `roof:levels=1`, `building:architecture=neo-baroque`, architect 辰野金吾, `start_date=1914-12-20`,
  重要文化財). https://www.openstreetmap.org/relation/4856156
- ja.wikipedia 東京駅 (read 2026-12-07), https://ja.wikipedia.org/wiki/%E6%9D%B1%E4%BA%AC%E9%A7%85 :
  red brick with granite, 3 storeys, 330 m long, domed halls at the north and south exits with
  octagonal ceilings, central imperial entrance, restored 2007-2012 to the 3-storey form with the
  domes re-roofed in copper sheet; the conventional platforms stand on a brick viaduct (高架).
- The two dome pavilions are mapped in the outline itself: octagonal projections on the plaza side
  with edges (122.36, 27.94)-(92.27, 29.68) and (-75.35, 38.73)-(-105.44, 40.48) in the building
  frame. Relation 4856161 named in the brief is not a dome: it is a `building:part=roof` with
  `roof:shape=round`, height 23, 30 x 30 m at the middle of the station (over the platforms),
  so it is left as a roof.
- Moats: `natural=water` ways and multipolygon relations in the scene box (OSM API map calls):
  和田倉濠, 大手濠, 天神濠, 平川濠, 心字池, 日比谷濠, 桔梗濠, 清水濠, 白鳥濠, 蛤濠, 馬場先濠 (23 features).
- Viaduct: every surface track in the bundle carries OSM `layer` 1-3 (245 / 17 / 4); there is no
  layer 0 surface track in the scene.

## Changes

- `scripts/rail_landmarks_b.py tokyo`: water layer (the bundle had none), `elev` 7 m on layer 1
  tracks and 14 m on layer >= 2 tracks, and on the 26 platforms next to them.
- `drawViaducts`: brick side walls with arch openings, deck slab, ballast and rails on top;
  platforms and their canopies lifted with the deck. Trains on those tracks are drawn lifted by the
  same height (`UrbanMapLayer.vehicleLift`, a grid lookup), labels follow them, signals sit on the deck.
- `landmark-tokyo-marunouchi.ldm`: massing from the OSM `building:part` relations inside the shell
  (tags read 2026-12-07): wings 4856157/4856162/4856163/4856164 and north end 4856165 `height=22`,
  `roof:height=5` (eave 17 m, slate roof to 22 m); dome-hall pavilions 4856158 `height=28`,
  `roof:height=11`, `roof:shape=pyramidal`; domes 4856159 `height=36`, `roof:height=9`,
  `roof:shape=dome` (drum to 27 m, dome to 36 m). Brick colour is the OSM `building:colour=#B22222`,
  roof the OSM `roof:colour=black` / `roof:material=slate`. Granite bands, three window rows, the
  dome window ring, finial (to 37.5 m) and the imperial porch follow photographs.
- Those building:part volumes are no longer extruded as beige blocks over the mesh: every part
  whose centre lies inside a landmark shell is carried by the mesh.
- `building=roof` outlines over the platforms (9 had no canopy flag and were drawn as opaque
  blocks) are canopies; the 12 over viaduct platforms stand on the deck (deck height + 6 m).

## Approximations (not measurements)

- The part heights are OSM tags, not surveys. The finial, window rows, bands, the 7 m viaduct
  storey, the 14 m upper deck and the canopy height (deck + 6 m) are estimates from photographs.
  The dome colour (brown copper) is a photo impression.
