# Port of Rotterdam (city reach): Erasmusbrug and water labels, 2026-12-07

## Sources

- Dutch Wikipedia, Erasmusbrug (https://nl.wikipedia.org/wiki/Erasmusbrug), read 2026-12-07: 284 m cable-stayed
  bridge with a 139 m bent asymmetric steel pylon ("De Zwaan"), an 89 m bascule bridge between Kop van Zuid and the
  pylon, the paint reads white but is a pale "baby blue", the bridge is lit white at night.
- English Wikipedia, Erasmusbrug (https://en.wikipedia.org/wiki/Erasmusbrug): 802 m long, 33.8 m wide, main span
  285 m, clearance 12.5 m, completed 1996, 16 pairs of front stay cables and 2 sets of back stay cables (photo caption).
- OSM (api.openstreetmap.org map call, 2026-12-07): bridge outline way 315069701 (`man_made=bridge`, wikidata
  Q1348188); bridge piers (`bridge:support=pier`) way 448910879 (pylon pier, centre 4.487227, 51.908902, 41 x 52 m),
  way 448910880 (4.488571, 51.908426, 106 m south-east: the end of the horizontal base), way 448910881 (bascule),
  way 931083211 (4.483783, 51.910270, 281 m north-west: end of the main span); seamark nodes 4462104484 (fixed span,
  clearance 12.5 m NAP, width 270 m) and 6501795561 (opening span, width 50.1 m).
- Photographs (Commons): `Erasmusbrug, September 2019.jpg`, `Erasmusbrug (15284241616).jpg`,
  `Erasmus bridge Rotterdam 2018 2.jpg`, and the scene's Esri satellite crop (pylon shadow).
- Water labels: Nominatim / OSM relation 1727547 (Maashaven, `water=harbour`, centre 4.4860941, 51.8977998) and
  waterway way 782692317 (Waalhaven).

## Erasmusbrug (`tools/models/erasmus_bridge.py`)

- Placed on the pylon pier; the axis (bearing 302 deg) runs through the base pier and the north pier, which are 106 m
  and 281 m from the pylon (284 m published main span). The OSM outline curves past the north pier, so its end-to-end
  bearing (310 deg) is not used.
- Photo readings: the lower pylon leans about 20 deg away from the main span from below the deck to a knee at 55-58 %
  of the height (78 m), the shaft above is nearly vertical, the top is cut on a slant with its high point on the
  main-span side, the front stays anchor between about 55 % and 93 % of the height, the back stays leave just below
  the top and land on the pier at the end of the horizontal base, a deep side girder (9 m at the pylon, 6 m at its
  end) at deck level. The satellite shadow puts the pylon foot at the image centre, consistent with the OSM pier.
- Not visible on any photograph (all are side views): one or two lower legs. The model uses two legs straddling the
  deck that join at the knee (the commonly described form), unverified.
- Deck surface 15 m: the published 12.5 m clearance plus a girder depth estimate. Road chains between stations -250
  and +465 m within 24 m of the axis are lifted to it.
- Stays: 16 per plane on two planes at the deck edges (16.9 m from the axis), deck anchors spread from 22 to 258 m
  along the main span; back stays 3 per plane to the base pier. Drawn as lines on the static overhead layer.
- Colour `#dce3ea` (sunlit) / `#c4ced8`; at night the model is baked floodlit white with a soft white glow (Dutch
  Wikipedia: "In het donker wordt de brug wit aangelicht"). Red obstruction lamp at the top: assumption.
- Two pieces: `landmark-rtm-erasmus-pylon-lower` (river to deck, 9 KB) and `-upper` (deck to top, 4 KB).

## Labels

- "Maashaven" moved from Katendrecht (4.477, 51.8995, on land) to the centre of the OSM harbour relation.
- "Waalhaven Basin" moved from the quay (4.447, 51.8895) onto the basin (4.4409, 51.8919).
- "Nieuwe Maas Channel" moved onto the river (4.4513, 51.9005); "Erasmus Bridge" over its navigation span
  (4.4856, 51.9096), which also separates it from the Kop van Zuid label (was 33 px apart in the wide view).
- Checked in `tests/harbor-landmarks.test.ts`: all four are inside the scene's water polygons.

## Open items

- Willemsbrug (red, two portal pylons) is still a flat deck.
- Bascule span joints and the counterweight basement are not drawn.
