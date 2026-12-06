# Contributing to LiveDiorama

Thank you for your interest in **LiveDiorama**!

## Architecture Guidelines

LiveDiorama separates responsibilities into three clean layers:
1. **`public/adapters/`** — Connects to an upstream data feed (AIS, GTFS, METAR, or recorded replay) and emits normalized entity snapshots.
2. **`public/core/`** — Shared coordinate projection, smooth camera, time/timelapse engine, and entity interpolation.
3. **`public/renderer/`** — Canvas 2D diorama rendering (map layers, scaled entity sprites, day/night atmosphere).

## Adding a New Scene (e.g., Rotterdam, Singapore, Seoul Station)

1. Create `public/scenes/<scene-id>/` with a `scene.js` manifest and `data/` directory.
2. Include a recorded offline sample (`data/sample-replay.json`) so anyone can run your scene with zero API keys.
3. Add English (`en`) and your local language strings under `public/i18n/`.
4. Verify all external data sources comply with their terms of use and local telecommunications laws (for example, do not stream restricted radio/ATC feeds).
5. Run the test suite: `node --test tests/*.test.mjs` (also checked automatically by GitHub Actions CI).
