# LiveDiorama

> **Live real-time open-data miniature web dioramas.**  
> [한국어 README](./README.ko.md) · Live Demo: [diorama24.live](https://diorama24.live)

**LiveDiorama** turns real-time public transport and maritime open data into calm, illustrated 2D miniature dioramas that run directly in your browser. Inspired by [Tiny SFO](https://tinysfo.com/), it is built as a lightweight, zero-build open-source codebase so anyone can fork and add their own harbor, rail hub, or city scene.

## Scenes

| Scene | Status | Live Data | Highlights |
| :--- | :--- | :--- | :--- |
| **Busan North Port** (`busan-north-port`) | **Live (Scene 1)** | Open Waters AIS (AISHub) · NOAA/AWC METAR (`RKPK`) | Real vessel sizes & types, Busan Harbor Bridge night lights, 6h Timelapse Replay, TV Mode, Bilingual EN/KO |
| **Seoul Station** (`seoul-station`) | Planned (Scene 2) | Seoul Metro `realtimePosition` · KORAIL/TAGO | 14 surface KTX platforms + underground Metro/AREX/GTX-A layers |

## Key Features

- **Real-time & 6h Timelapse Replay:** Switch between live AIS traffic and a recorded real-world 6-hour timelapse (`60x / 180x / 360x`) with timeline scrubbing. Ships move slowly in real life, so timelapse brings the whole harbor alive in seconds.
- **Zero-API-Key Local Mode:** Ships with a real recorded dataset (`public/scenes/busan-north-port/data/sample-replay.json`) so contributors can run the full diorama locally without any API keys, and the live site gracefully falls back if upstream feeds hiccup.
- **Bilingual UI (i18n):** English by default with instant switching to Korean (`EN / 한국어` or `?lang=ko`).
- **TV Mode & Vessel Collection:** Auto-follows moving vessels across the harbor and tracks spotted vessels by type and flag.
- **Day / Dusk / Night Atmosphere:** Automatically follows KST solar elevation (or manual override) with navigation lights, blinking harbor beacons, Busan Harbor Bridge LED illumination, and live METAR weather.

## Architecture (3 Clean Boundaries)

LiveDiorama intentionally avoids premature plugin frameworks while keeping three strict module boundaries so adding Scene 2 (Seoul Station) cleanly extracts the shared engine:

```text
public/
├── adapters/   # External feeds -> normalized entity stream (AIS, Replay, METAR)
├── core/       # Projection (WGS84 <-> world), camera, time/replay, interpolation
├── renderer/   # Canvas 2D miniature map, scaled vessel sprites, day/night atmosphere
├── i18n/       # English (default) & Korean dictionaries
└── scenes/     # Scene manifests, curated landmarks, recorded replay & OSM map JSON
functions/api/  # Cloudflare Pages Functions edge-caching proxies (AIS 20s, Track 60s, Weather 5m)
```

## Quick Start (Zero Build)

No bundler or build step is required. Serve `public/` with any static HTTP server:

```bash
python3 -m http.server 8080 --directory public
# Open http://localhost:8080 (or http://localhost:8080/?lang=ko)
```

In local static mode without `/api/*` proxies, LiveDiorama automatically uses its recorded real-world Busan North Port sample replay (and optionally connects directly to Open Waters AIS when Live mode is selected).

### Refreshing OSM Map & Sample Replay Data

```bash
python3 scripts/fetch_busan_osm.py      # Re-compile Busan North Port OSM geometry
python3 scripts/record_busan_sample.py  # Record a fresh real 6h AIS snapshot & tracks
```

## Licensing & Attribution (3-Part Separation)

See [LICENSE](./LICENSE) and [LICENSE-ASSETS.md](./LICENSE-ASSETS.md) for full details:
- **Source Code:** MIT License (`LICENSE`)
- **Original Scene Visuals & Copy:** CC BY-SA 4.0 (`LICENSE-ASSETS.md`)
- **External Open Data:**
  - Map geometry: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL)
  - Vessel positions (AIS): [Open Waters AIS](https://openwaters.io/ais/) · [AISHub](https://www.aishub.net) (personal/non-commercial open-source use; not for navigation)
  - Weather (METAR): NOAA / Aviation Weather Center (`RKPK`)

## Contributing

Want to add your own city's port, rail station, or transit hub? Check [CONTRIBUTING.md](./CONTRIBUTING.md).
