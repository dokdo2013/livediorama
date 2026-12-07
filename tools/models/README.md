# Vehicle models

Every car, bus, truck, train, ship and aircraft in LiveDiorama is a small 3D model built by
these Blender Python scripts from published real-world dimensions, exported to `public/models/*.ldm`.

    blender -b -P tools/models/build_all.py            # everything
    blender -b -P tools/models/build_all.py -- ships   # one family (road, rail, ships, aircraft)

- `landmarks.py` / `seoul284.py` / `busan_bridge.py` / `changi.py` (Changi tower, Jewel dome): baked architectural landmarks that replace one
  mapped feature in a scene (SFO control tower, Culture Station Seoul 284, Busan Harbor Bridge pylon). Evidence and approximation limits for each
  are in `docs/fidelity/`.
- `sydney_bridge.py` / `opera_house.py` / `erasmus_bridge.py`: harbour landmarks placed by
  `src/renderer/diorama/harbor-landmarks.ts` (docs/fidelity/sydney-harbour.md, docs/fidelity/rotterdam-port.md).
- `koehlbrand_bridge.py` / `stonecutters_bridge.py` / `elbphilharmonie.py`: Köhlbrandbrücke pylon (Hamburg), Stonecutters Bridge
  tower (Hong Kong), both split at the deck like the Busan pylon, and the Elbphilharmonie on its OSM footprint.
  See `docs/fidelity/hamburg-port.md` and `docs/fidelity/hong-kong-port.md`.
- `gru.py`: São Paulo/Guarulhos ATC tower (photo-derived, ~48 m estimate). See `docs/fidelity/sao-paulo-gru.md`.
- `towers_a.py`: Dubai, Heathrow and Haneda ATC towers (photo- and satellite-derived). See `docs/fidelity/airport-towers-dxb-lhr-hnd.md`.
- `ldm.py`: mesh helpers (boxes, cylinders, lofts, body shells with paint bands) and the exporter.
- Axes: +X forward, +Y left, +Z up, meters; z = 0 is the ground or waterline.
- Faces belong to named material slots (`body`, `stripe`, `hull`, `tail`, ...). The runtime
  recolors slots per livery, so one model serves every operator.
- At runtime `src/renderer/models/sprites.ts` renders a model once per heading with the diorama
  camera's exact tilt and reuses the bitmap.

The built `.ldm` files are committed so CI and contributors do not need Blender.
