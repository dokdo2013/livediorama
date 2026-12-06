# Roadmap

LiveDiorama has evolved from two live Busan ports into a **24-hub global real-time miniature platform** spanning Maritime, Aviation, Rail, and Bus Transit. Current release: **v1.2.0**.

## Completed Milestones

### v0.1 – v0.3: Maritime foundation & World Atlas
- [x] Busan North Port & Busan New Port OSM Canvas 2D dioramas, Open Waters AIS, official PNIT / PNC / HPNT / BNCT berth schedules.
- [x] Strict TypeScript architecture, semantic Day / Dusk / Night themes, custom SVG iconography, Storybook Theme x Locale Matrix, and World Atlas Explorer (`?view=world`).

### v0.4 – v0.7: Multi-domain Rail, Transit & Aviation engines
- [x] Urban rail & express bus corridor engines (`Seoul Station`, `Seoul Express Bus Terminal`, `Tokyo Station`, `Busta Shinjuku`).
- [x] Multi-airport aviation engine (`Incheon Airport`, `San Francisco SFO`) with live ADS-B cascade, runway separation, and ICAO markings.
- [x] Multi-level station cutaways (`L`, `[` / `]`), real-time solar shadows, two-finger touch rotation, compass, and live METAR precipitation/fog.

### v0.8 – v1.0: 24 Global Live Hubs & 3D Miniature Models
- [x] Unified data-driven OSM compilers (`scripts/fetch_*_scene.py`) scaling LiveDiorama to **24 live hubs** across Asia, Oceania, Middle East, Europe, and the Americas with 15 localized region packs.
- [x] 39 Blender-authored real-scale 3D `.ldm` vehicle/vessel/train/aircraft models with WebGL sprite baking, dynamic headlights/navigation lamps, and true building occlusion.
- [x] Authentic per-hub local timezones driving Auto Day/Dusk/Night solar lighting and clocks.

### v1.1 – v1.2: Viewport API Fortress, Multi-Source Live Telemetry & Global Rebrand
- [x] Viewport-only API anti-scraping barrier (`functions/_middleware.js` + `_guard.js`: HMAC-SHA256 `HttpOnly` cookie + `X-LD-Token`, `Sec-Fetch-Site: same-origin`, 24-scene allowlist, internal Cloudflare Edge cache coalescing).
- [x] Live official rail feeds (Swiss SBB, London TfL, NYC MTA GTFS-RT protobuf, Seoul Open Data, Tokyo ODPT), FlightAware AeroAPI route/gate enrichment, TfNSW Sydney Ferries GTFS-RT, TomTom / TOPIS / Korea ITS / TfL live road flow, and Open-Meteo 15-min weather + marine wave height.
- [x] Global multi-domain brand identity (`Cartographic Diorama Instrument`, isometric diorama tile logo & favicon, cross-domain Spotted collection modal, updated EN/KO copy & docs).

## Ongoing & Upcoming Direction

- [ ] **Real-data parity across all 24 hubs:** Replace remaining timetable/replay fallbacks wherever permitted official live feeds become available, while keeping provenance transparent.
- [ ] **Per-hub graphic & architectural fidelity:** Continue deep-dive improvements on airport aprons, jet bridges, terminal silhouettes, rail yards, and waterfront landmarks.
- [ ] **Community hub contributions:** Welcome new global hub proposals via the [issue form](https://github.com/dokdo2013/livediorama/issues/new/choose) with verified OSM bounds and open-data provenance.

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [CHANGELOG.md](./CHANGELOG.md) for contributor guidelines and detailed release notes.
