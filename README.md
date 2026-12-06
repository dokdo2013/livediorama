# LiveDiorama

[![CI](https://img.shields.io/github/actions/workflow/status/dokdo2013/livediorama/ci.yml?branch=main&label=CI)](https://github.com/dokdo2013/livediorama/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live_Demo-diorama24.live-0B6E87)](https://diorama24.live)
[![Storybook](https://img.shields.io/badge/Storybook-Design_System-FF4785)](https://diorama24.live/storybook/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)](https://www.typescriptlang.org/)
[![Code: MIT](https://img.shields.io/badge/Code-MIT-0F7A4F)](./LICENSE)
[![Assets: CC BY-SA 4.0](https://img.shields.io/badge/Assets-CC_BY--SA_4.0-9A5A06)](./LICENSE-ASSETS.md)

**Real places, live open data, miniature worlds.** LiveDiorama v0.3.0 turns harbor traffic into illustrated 2D dioramas, with a global atlas connecting today's ports to future rail and aviation scenes.

[한국어](./README.ko.md) · [Explore the world](https://diorama24.live/?view=world) · [Contribute](./CONTRIBUTING.md) · [Roadmap](./ROADMAP.md) · [Changelog](./CHANGELOG.md)

## See it in action

![Busan North Port in the English Day theme, with detailed buildings, piers, and Busan Harbor Bridge](./docs/screenshots/busan-north-port-day.png)

**Busan North Port, EN / Day.** Precision OpenStreetMap buildings, piers, and bridge geometry frame live harbor traffic.

![Busan New Port in the Korean Night theme, with container ships and illuminated cranes around a rectangular basin](./docs/screenshots/busan-new-port-night.png)

**Busan New Port, KO / Night.** The rectangular container basin, animated glowing cranes, and 11 berthed mega container ships captured from PNIT, PNC, and HPNT schedules. Vessel counts change with the feed.

![Global World Atlas Explorer with live maritime pins and planned rail and aviation scenes](./docs/screenshots/world-atlas.png)

**Global World Atlas Explorer.** Live maritime pins sit alongside Rail and Aviation blueprints, including Seoul Station and Incheon Airport. Open it with [`?view=world`](https://diorama24.live/?view=world).

![Storybook showing the Harbor Chart Instrument design system across six theme and locale combinations](./docs/screenshots/storybook-design-system.png)

**Harbor Chart Instrument in Storybook.** A six-cell Day / Dusk / Night × EN / KO matrix makes theme and locale differences easy to review.

## What is live

| Scene | Domain | Status | Data and character |
| :--- | :--- | :--- | :--- |
| [Busan North Port](https://diorama24.live/?scene=busan-north-port) | Maritime | Live | Open Waters AIS, RKPK METAR, precision OSM geometry, Busan Harbor Bridge |
| [Busan New Port](https://diorama24.live/?scene=busan-new-port) | Maritime | Live | Zero-cost official PNIT / PNC / HPNT berth schedules combined with Open Waters AIS, container terminals, RKPK METAR |
| Seoul Station | Rail | Blueprint | Planned surface and underground railway layers for v0.4 |
| Incheon Airport / San Francisco (SFO) | Aviation | Blueprint | Planned airport scenes for v0.5 |

Blueprints are plans, not live transit feeds. See the [roadmap](./ROADMAP.md) for scope.

## Highlights

- **Global World Atlas:** Browse scene locations and distinguish live ports from planned Rail and Aviation scenes at `?view=world`.
- **Two Busan ports:** North Port's detailed waterfront and New Port's container basin share live AIS and weather. New Port combines official terminal berth schedules with AIS so scheduled berth occupancy and moving vessels can appear together. Schedule-derived positions represent assigned berths, not measured AIS fixes.
- **Multi-Domain Architecture:** `src/domains/` defines Maritime / Rail / Aviation domain metadata and types. Shared projection, camera, time, and scene infrastructure support future domains; the current live renderers focus on maritime scenes.
- **Harbor Chart Instrument:** [DESIGN.md](./DESIGN.md), semantic Day / Dusk / Night tokens, 51 custom SVG icons, and zero emojis in the UI. [Storybook](https://diorama24.live/storybook/) documents primitives, HUD patterns, modals, and the six-cell Theme × Locale Matrix.
- **Live and replay:** Recorded six-hour AIS replays with `60x / 180x / 360x` playback, a graduated scrubber, and KST timestamps.
- **Explore and Monitor:** Pan, zoom, and inspect vessels, or use the TV-style monitor surface with a large clock, ticker, and auto-hiding controls.
- **English and Korean:** English is the default; switch in the UI or use `?lang=ko`. Strict TypeScript keeps message keys aligned.

## Quickstart

Use Node.js 22, matching CI, on your development machine. No API key is needed to explore the bundled recorded samples.

```bash
git clone https://github.com/dokdo2013/livediorama.git
cd livediorama
npm install
npm exec vite -- --host 127.0.0.1
```

Open the local URL printed by Vite. Try `/?view=world`, `/?scene=busan-new-port`, or `/?lang=ko`. Use replay for recorded data; live `/api/*` routes are served by Cloudflare Pages Functions in deployment and are not provided by Vite alone. The [hosted demo](https://diorama24.live) includes those edge routes.

Contributor checks and production builds:

```bash
npm run typecheck
npm test
npm run lint:design
npm run build
npm run build-storybook
```

The application builds to `dist/`; Storybook builds to `dist/storybook/`. See [CONTRIBUTING.md](./CONTRIBUTING.md) for scene registration, data samples, and review expectations.

## Architecture

Data adapters normalize live feeds and recorded samples. The shared core handles coordinates, camera, time, and entities. Scene configuration connects those pieces to Canvas 2D rendering and a bilingual HUD.

```text
DESIGN.md              Harbor Chart Instrument design specification
src/
  domains/             Maritime / Rail / Aviation metadata and types
  types/               Shared TypeScript contracts
  core/                Projection, camera, time, entity state
  adapters/            AIS, terminal berth schedules, METAR, replay
  scenes/              Registry, scene manifests, harbor feed, controller
  renderer/            Canvas 2D maps, vessels, atmosphere, world atlas
  design-system/       Tokens, 51 SVG icons, primitives, patterns, modals
  i18n/                English and Korean messages
public/scenes/         Compiled OSM maps and recorded scene samples
public/data/           World atlas geometry
functions/api/         Cloudflare Pages edge-cached data proxies
stories/               Storybook components and Theme × Locale Matrix
tests/                 Vitest core, UI contract, and data-schema checks
scripts/               Map compilation and sample recording tools
```

## Contributing and community

Start with [CONTRIBUTING.md](./CONTRIBUTING.md), propose a scene through the [issue forms](https://github.com/dokdo2013/livediorama/issues/new/choose), and follow our [Code of Conduct](./CODE_OF_CONDUCT.md). Report vulnerabilities privately using [SECURITY.md](./SECURITY.md).

## License and attribution

Three separate sets of terms apply. See [LICENSE-ASSETS.md](./LICENSE-ASSETS.md) for scope and contributor requirements.

1. **Source code: [MIT](./LICENSE).** Preserve the copyright and permission notice when reusing code.
2. **Original scene visuals and localization copy: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).** Credit LiveDiorama contributors, link the license, indicate changes, and share adaptations under the same license. Third-party data retains its own terms.
3. **External data: upstream terms apply.** Map geometry credits © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under ODbL. AIS and recorded AIS data credit [Open Waters](https://openwaters.io/ais/) and [AISHub](https://www.aishub.net), subject to their usage limits and commercial-use conditions. Official berth schedules credit PNIT, PNC, and HPNT; zero-cost access does not grant unrestricted redistribution. Weather observations come from [NOAA / Aviation Weather Center](https://aviationweather.gov/) METAR, including RKPK.

### Live data sources and attribution

API keys are read only from Cloudflare Pages environment variables. When a key is absent, the matching feed falls back honestly (`live: false` or `route: null`); nothing is fabricated. Every `/api/*` route stays behind the same-origin, HMAC-cookie, scene-allowlist barrier.

- **Aircraft positions:** [adsb.fi](https://adsb.fi), [adsb.lol](https://adsb.lol), [airplanes.live](https://airplanes.live) (15 s). Because these feeds refuse Cloudflare Workers egress, an HMAC-signed relay on an always-on host (`ops/adsb-relay/relay.py`, `RELAY_URL` / `RELAY_SECRET`, both secret_text because wrangler.toml makes Pages ignore plain-text dashboard vars) fetches adsb.fi for the 8 airport scenes only, at most 1 request per second with a 10 s cache.
- **Flight routes, gates, and times:** [FlightAware AeroAPI](https://www.flightaware.com/commercial/aeroapi/) (`FLIGHTAWARE_API_KEY`). Airport boards are cached for 2 h and per-callsign lookups for 2 h, with at most 3 lookups per poll and 190 per day. The worst-case month is $88.97 against the $100 Standard minimum (the calculation is in `functions/api/_flightaware.js`). Data courtesy of FlightAware.
- **Road flow:** [TomTom Traffic Flow](https://developer.tomtom.com/traffic-api) (`TOMTOM_API_KEY`) with nearby-arterial probes when the scene centre is not a road. Korea, Japan, and Panama have no TomTom flow coverage. For Seoul Station and the Express Bus Terminal, LiveDiorama uses Seoul TOPIS link speeds from the [Seoul Open Data Plaza](https://data.seoul.go.kr) TrafficInfo API (`SEOUL_OPENAPI_KEY`). For Busan (and as a Seoul fallback), it uses the [Korea National ITS](https://www.its.go.kr/opendata/) trafficInfo API (`ITS_API_KEY`). London uses the [TfL](https://tfl.gov.uk) Road API. Japan stays on the time-of-day fallback.
- **Sydney Harbour ferries:** [Transport for NSW Open Data](https://opendata.transport.nsw.gov.au) Sydney Ferries GTFS-RT vehicle positions (`TFNSW_API_KEY`, CC BY 4.0), merged with AIS. AIS duplicates are removed, and no MMSI is invented.
- **Rail:** SBB / transport.opendata.ch, TfL, MTA GTFS-RT, Seoul Open Data Plaza realtime subway arrivals (`SEOUL_API_KEY`), and ODPT Tokyo (`ODPT_API_KEY`).

LiveDiorama is a visualization, not a navigation tool. Scheduled berth occupancy and recorded samples must not be treated as current measured positions.
