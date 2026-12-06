# LiveDiorama

> **Live real-time open-data 2D miniature web dioramas.**  
> [한국어 README](./README.ko.md) · Live Demo: [diorama24.live](https://diorama24.live) · Design System Storybook: [diorama24.live/storybook/](https://diorama24.live/storybook/)

**LiveDiorama** turns real-time maritime and transit open data into illustrated 2D miniature dioramas paired with a quiet, WCAG-verified **"Harbor Chart Instrument"** HUD. Built with strict TypeScript (`strict: true`), a unified token-driven Design System (`DESIGN.md` + Storybook), and zero emojis.

## Scenes

| Scene | Status | Live Data | Highlights |
| :--- | :--- | :--- | :--- |
| **Busan North Port** (`busan-north-port`) | **Live** | Open Waters AIS (AISHub) · NOAA/AWC METAR (`RKPK`) | Real vessel dimensions & classes, Busan Harbor Bridge night LEDs, 39 OSM quay cranes, 6h Timelapse Replay |
| **Busan New Port** (`busan-new-port`) | **Live** | Open Waters AIS (AISHub) · NOAA/AWC METAR (`RKPK`) | North/West/South automated container terminals, Gadeokdo approach channel, 300m mega container ships |
| **Seoul Station** (`seoul-station`) | Planned | Seoul Metro `realtimePosition` · KORAIL/TAGO | 14 surface KTX platforms + underground Metro/AREX/GTX-A layers |

## Key Features

- **Strict TypeScript + Multi-Scene Architecture:** Type-safe core projection, camera, time engine, vessel store, Canvas 2D renderer with screen-space label collision avoidance, and instant scene switching (`Busan North Port` ↔ `Busan New Port`, or `?scene=busan-new-port`).
- **Harbor Chart Instrument Design System (`DESIGN.md` + Storybook):** Semantic Day / Dusk / Night tokens verified for WCAG AA/AAA contrast, 45 custom stroke-1.5 SVG icons (zero emojis), reusable UI primitives/patterns, and a live [Storybook](https://diorama24.live/storybook/) with a 6-cell Day/Dusk/Night × EN/KO visual verification matrix.
- **Real-time & 6h Timelapse Replay:** Switch between live AIS traffic and a recorded real-world 6-hour timelapse (`60x / 180x / 360x`) with a graduated scrubber and KST timestamp readout.
- **Explore & Monitor (TV Mode) Surfaces:** Free pan/zoom/inspect in Explore mode, or switch to Monitor mode for a lean-back display with display-scale KST clock, 1-line harbor ticker, and auto-hiding controls.
- **Bilingual UI (i18n):** English by default with compile-time verified Korean parity (`EN / 한국어` or `?lang=ko`).

## Project Structure

```text
DESIGN.md           # Google DESIGN.md specification (Harbor Chart Instrument)
src/
├── design-system/  # Semantic Day/Dusk/Night tokens, 45 SVG icons, primitives, HUD patterns, modals
├── types/          # Strict TypeScript domain & manifest interfaces
├── i18n/           # English (default) & Korean (Record<MessageKey, string>)
├── core/           # Tangent-plane meter projection, camera, time engine, vessel store
├── adapters/       # Open Waters AIS proxy/direct, sample replay, METAR weather
├── renderer/       # Multi-scene Canvas 2D map, collision-free vessel sprites, atmosphere
└── scenes/         # Busan North Port & Busan New Port manifests, harbor feed, app controller
stories/            # Storybook 8 stories (Foundations, Primitives, HUD Patterns, Modals, 6-Cell Matrix)
public/scenes/      # OpenStreetMap compiled geometry & recorded real 6h AIS replays
functions/api/      # Cloudflare Pages Functions edge-caching proxies (AIS 20s, Track 60s, Weather 5m)
tests/              # Vitest unit, i18n, icon, collision, and data schema tests
```

## Development & Verification

```bash
npm install
npm run typecheck        # Strict TypeScript check
npm test                 # Vitest unit & data schema tests
npm run lint:design      # Validate DESIGN.md specification
npm run build            # Production Vite bundle -> dist/
npm run build-storybook  # Build Design System Storybook -> dist/storybook/
```

### Refreshing OSM Map & Sample Replay Data

```bash
python3 scripts/fetch_busan_osm.py
python3 scripts/record_busan_sample.py
python3 scripts/fetch_busan_new_port_osm.py
python3 scripts/record_busan_new_port_sample.py
```

## Licensing & Attribution (3-Part Separation)

See [LICENSE](./LICENSE) and [LICENSE-ASSETS.md](./LICENSE-ASSETS.md) for full details:
- **Source Code:** MIT License (`LICENSE`)
- **Original Scene Visuals & Copy:** CC BY-SA 4.0 (`LICENSE-ASSETS.md`)
- **External Open Data:**
  - Map geometry: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL)
  - Vessel positions (AIS): [Open Waters AIS](https://openwaters.io/ais/) · [AISHub](https://www.aishub.net) (personal/non-commercial open-source use; not for navigation)
  - Weather (METAR): NOAA / Aviation Weather Center (`RKPK`)
