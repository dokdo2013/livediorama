# Changelog

Notable changes to LiveDiorama are recorded here. Entries summarize the repository's v0.1, v0.2, and v0.3 implementation milestones; dates and release tags are omitted where no published release metadata is established.

## Unreleased

### Added

- FlightAware AeroAPI hybrid enrichment for the 8 airport scenes. Live ADS-B aircraft now carry a `route` object: origin/destination (ICAO, IATA, city, name, time zone), terminals, gates, status, registration, aircraft type, scheduled/estimated/actual gate times, IATA flight number, and operator. `/api/flights` also reports `enrichment: { provider, matched, total }`. Airport boards and per-callsign lookups are cached for 2 h, failed lookups for 30 min, with at most 3 lookups per poll and 190 per day, for a worst case of $88.97 per month.
- Aircraft inspector card rows for route (ICN → JFK with cities), departure/arrival local times, gates and terminals, flight status, and type/registration. Rows without data are hidden. A Storybook `AircraftCardRoute` story was added.
- Korean road flow: Seoul TOPIS link speeds (Seoul Open Data Plaza TrafficInfo) for Seoul Station and the Express Bus Terminal, and Korea National ITS trafficInfo bbox speeds for Busan North Port and Busan New Port. Stale upstream samples are rejected.
- Transport for NSW Sydney Ferries GTFS-RT vehicle positions merged into the Sydney Harbour AIS feed (`tfnsw-<vehicle id>`, no synthetic MMSI, AIS duplicates removed).
- Seoul city bus arrivals (Seoul TOPIS via data.go.kr 15000314) at the Express Bus Terminal median-lane stop, merged into `/api/buses` for `seoul-express-bus` as live records.
- Unit tests for FlightAware normalization and matching, TomTom validity, Seoul/ITS parsing, the GTFS-RT VehiclePosition decoder, ferry dedupe, Seoul subway ETA correction, and route formatting.

### Changed

- TomTom flow now discards invalid segments (free-flow ≤ 0, implausible current speed) and averages nearby arterial probes, which fixes the Port of Los Angeles 0/0 reading. Scenes without TomTom coverage (Korea, Japan, Panama) skip the call.
- The GTFS-RT protobuf reader moved to a shared `functions/api/_gtfsrt.js` module.
- Busta Shinjuku no longer opens on the sample simulation: the Toei route index is served stale-while-revalidate with a bundled ODPT snapshot for cold edges, ODPT 429/5xx are retried once, the last good live positions cover short outages, and the client retries after 4/8/12 s before the 20 s poll.
- Bus cards use bus-specific status labels from the official time (due, at the stop, boarding, departed) and label TAGO locations as the last reported location; the collection list shows bay names in Korean; the "simulated buses ready" log appears only when the official bus feed does not answer.
- Seoul subway arrivals correct `barvlDt = 0` using `arvlMsg2`, `arvlCd`, and the time elapsed since `recptnDt`.

## v0.3.0

### Added

- Global World Atlas Explorer at `?view=world`, with live maritime pins and Rail / Aviation blueprints.
- Maritime / Rail / Aviation domain metadata and shared types in `src/domains/`.
- Official PNIT, PNC, and HPNT berth-schedule feeds for Busan New Port, combined with Open Waters AIS at zero terminal-feed access cost.
- Recorded berth samples for exploring schedule-derived occupancy without API keys.
- Additional custom SVG icons, bringing the Harbor Chart Instrument set to 51.

### Changed

- Refined OSM geometry for buildings, piers, bridges, and the Busan New Port container basin.
- Improved berth-aligned mega container ship placement and animated glowing cranes.
- Connected scene discovery, domain metadata, and atlas navigation.

### Fixed

- Removed an unused HUD theme field to satisfy TypeScript checks.

## v0.2.0

### Added

- Busan New Port and multi-scene switching.
- Harbor Chart Instrument design system, DESIGN.md, semantic Day / Dusk / Night tokens, and 45 custom SVG icons with zero emojis in the UI.
- Storybook components, HUD patterns, modals, and the six-cell Theme × Locale Matrix.
- Strict TypeScript, Vitest, design-spec lint, and application / Storybook builds in CI.

### Changed

- Migrated browser application code from `public/` JavaScript to typed modules in `src/`.
- Kept compiled maps and recorded replay data under `public/scenes/`.
- Improved default framing for New Port terminals and the Gadeokdo approach channel during the v0.2 development milestone.

## v0.1.0

### Added

- Initial Busan North Port 2D diorama, OSM-derived harbor geometry, and scaled vessel rendering.
- Open Waters AIS vessel traffic and NOAA / Aviation Weather Center RKPK METAR observations.
- Recorded six-hour replay, playback speeds, and KST time controls.
- English / Korean localization, Explore controls, and Monitor / TV mode.
- Cloudflare Pages deployment and edge-cached AIS, track, and weather proxies.
- MIT source licensing and separate CC BY-SA 4.0 original asset / copy licensing, with upstream data attribution.

See the [roadmap](./ROADMAP.md) for planned Rail, Aviation, and community port work.
