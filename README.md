# LiveDiorama

[![CI](https://img.shields.io/github/actions/workflow/status/dokdo2013/livediorama/ci.yml?branch=main&label=CI)](https://github.com/dokdo2013/livediorama/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live_Demo-diorama24.live-0B6E87)](https://diorama24.live)
[![Storybook](https://img.shields.io/badge/Storybook-Design_System-FF4785)](https://diorama24.live/storybook/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)](https://www.typescriptlang.org/)
[![Code: MIT](https://img.shields.io/badge/Code-MIT-0F7A4F)](./LICENSE)
[![Assets: CC BY-SA 4.0](https://img.shields.io/badge/Assets-CC_BY--SA_4.0-9A5A06)](./LICENSE-ASSETS.md)

**Real places, live data, miniature worlds.** LiveDiorama turns 24 major global transport hubs across **Aviation, Maritime, Rail, and Bus Transit** into living illustrated miniature dioramas powered by real-time telemetry, real-scale 3D models, local solar lighting, and live weather.

[한국어](./README.ko.md) · [Explore the World Atlas](https://diorama24.live/?view=world) · [Contribute](./CONTRIBUTING.md) · [Roadmap](./ROADMAP.md) · [Changelog](./CHANGELOG.md)

## 24 Global Live Hubs

### Aviation (8 International Airports)
| Hub | Code | Highlights & Live Feeds |
| :--- | :--- | :--- |
| [Incheon International Airport](https://diorama24.live/?scene=incheon-airport) | `RKSI · ICN` | 4 parallel runways, T1/Concourse/T2 aprons, live ADS-B + FlightAware routes & gates, RKSI METAR |
| [San Francisco International Airport](https://diorama24.live/?scene=san-francisco-airport) | `KSFO · SFO` | Intersecting 28L/28R & 01L/01R runways on San Francisco Bay, live ADS-B + FlightAware, KSFO METAR |
| [London Heathrow Airport](https://diorama24.live/?scene=london-heathrow) | `EGLL · LHR` | Parallel 09/27 runways, Terminals 2 to 5, live ADS-B + FlightAware, EGLL METAR |
| [Dubai International Airport](https://diorama24.live/?scene=dubai-airport) | `OMDB · DXB` | Parallel 12/30 runways, Emirates A380 concourses, live ADS-B + FlightAware, OMDB METAR |
| [Tokyo Haneda Airport](https://diorama24.live/?scene=tokyo-haneda) | `RJTT · HND` | Tokyo Bay 4-runway layout (A to D), live ADS-B + FlightAware, RJTT METAR |
| [Paris Charles de Gaulle](https://diorama24.live/?scene=paris-cdg) | `LFPG · CDG` | Dual parallel 08/09 runway pairs, T1 & T2 halls, live ADS-B + FlightAware, LFPG METAR |
| [Frankfurt Airport](https://diorama24.live/?scene=frankfurt-airport) | `EDDF · FRA` | 07/25 parallels + Runway 18 West, live ADS-B + FlightAware, EDDF METAR |
| [New York JFK Airport](https://diorama24.live/?scene=new-york-jfk) | `KJFK · JFK` | Jamaica Bay 13/31 & 04/22 runway grid, Central Terminal Area, live ADS-B + FlightAware, KJFK METAR |

### Maritime (9 Global Ports & Straits)
| Hub | Code | Highlights & Live Feeds |
| :--- | :--- | :--- |
| [Busan North Port](https://diorama24.live/?scene=busan-north-port) | `KRPUS · N` | Busan Harbor Bridge, waterfront piers, Open Waters AIS, Korea ITS road flow, Open-Meteo marine waves |
| [Busan New Port](https://diorama24.live/?scene=busan-new-port) | `KRPUS · W` | Official PNIT / PNC / HPNT / BNCT berth schedules, Korea ITS road flow, marine waves; Open Waters AIS reception is sparse here (0-7 ships, shown as such, never filled with recorded ships) |
| [Port of Rotterdam](https://diorama24.live/?scene=rotterdam-port) | `NLRTM` | Nieuwe Maas, Erasmus Bridge, Waalhaven & Maashaven basins, Open Waters AIS, TomTom road flow |
| [Singapore Strait & PSA](https://diorama24.live/?scene=singapore-strait) | `SGSIN` | Pasir Panjang, Keppel & Brani terminals, TSS shipping lane, Open Waters AIS, marine waves |
| [Port of Los Angeles / Long Beach](https://diorama24.live/?scene=port-of-los-angeles) | `USLAX` | San Pedro Bay, Pier 400 & Long Beach Middle Harbor, Open Waters AIS, TomTom road flow |
| [Panama Canal (Miraflores & Cocoli)](https://diorama24.live/?scene=panama-canal) | `PAPTY` | Miraflores & Cocoli locks, Pacific approach, Open Waters AIS, marine waves; road traffic is a labelled simulation (no live road feed covers Panama) |
| [Port of Hamburg](https://diorama24.live/?scene=hamburg-port) | `DEHAM` | Elbe fairway, Burchardkai & HafenCity, Open Waters AIS, TomTom road flow |
| [Sydney Harbour](https://diorama24.live/?scene=sydney-harbour) | `AUSYD` | Circular Quay, Opera House & Harbour Bridge, TfNSW live Sydney Ferries GTFS-RT + AIS, TomTom road flow |
| [Hong Kong Victoria Harbour](https://diorama24.live/?scene=hong-kong-port) | `HKHKG` | Victoria Harbour & Kwai Tsing container terminals, Open Waters AIS, TomTom road flow |

### Rail & Bus Transit (7 Multi-Level Urban Hubs)
| Hub | Code | Highlights & Live Feeds |
| :--- | :--- | :--- |
| [Seoul Station](https://diorama24.live/?scene=seoul-station) | `KRSEL · RAIL` | Multi-level cutaways (Surface KTX, B1/B2 Metro 1 & 4, AREX, GTX-A), Seoul live subway + TOPIS road flow |
| [Tokyo Station](https://diorama24.live/?scene=tokyo-station) | `JPTYO · RAIL` | Marunouchi & Yaesu Shinkansen decks, live Toei Bus count at the station stops and live Toei Subway trains at Otemachi/Nihombashi (ODPT), MLIT JARTIC road volume; JR and Marunouchi trains are a labelled simulation (no public train positions) |
| [Zurich HB](https://diorama24.live/?scene=zurich-hb) | `CHZRH · RAIL` | 26-track Gleisfeld fan + underground platforms, live Swiss Open Transport Data (SBB) + TomTom road flow |
| [New York Grand Central](https://diorama24.live/?scene=new-york-gct) | `USNYC · RAIL` | Park Ave tunnel & multi-level terminal, live MTA Subway, Metro-North & LIRR GTFS-RT protobuf + TomTom road flow |
| [London St Pancras & King's Cross](https://diorama24.live/?scene=london-st-pancras) | `GBLON · RAIL` | Eurostar HS1 & East Coast throat, live Realtime Trains (St Pancras, King's Cross LNER) & TfL arrivals + live TfL Road traffic |
| [Seoul Express Bus Terminal](https://diorama24.live/?scene=seoul-express-bus) | `KRSEL · BUS` | Gyeongbu & Central City Honam express decks, multi-level cutaway, TAGO arrival predictions + timetable, Seoul TOPIS road flow |
| [Busta Shinjuku](https://diorama24.live/?scene=shinjuku-busta) | `JPTYO · BUS` | Shinjuku South 4F express bus deck & Koshu-Kaido ramp over JR tracks, live ODPT Toei Bus + GTFS-JP timetable, MLIT JARTIC road volume |

## Highlights

- **Global World Atlas (`?view=world`):** Browse all 24 live hubs by region or domain (Maritime, Aviation, Rail, Bus) on an interactive world map.
- **Real-Scale 3D Miniature Models & Regional Packs:** 39 Blender-built `.ldm` models (aircraft, ships, trains, buses, trucks, regional cars) baked into camera-matched WebGL sprites with true building occlusion, real solar shadows, and 15 localized region packs (`src/regions/`).
- **Multi-Level Station Cutaways:** Press `L` (or `[` / `]`) at multi-level hubs to pull underground rail decks out from beneath city blocks.
- **Authentic Local Time, Lighting & Live Weather:** Each hub uses its real local timezone for Auto Day / Dusk / Night solar lighting, fused with live NOAA METAR + Open-Meteo 15-minute rain, snow, fog, cloud cover, and marine wave height.
- **Cartographic Diorama Instrument (`DESIGN.md`):** Semantic Day / Dusk / Night tokens, custom 24x24 SVG iconography with zero emojis in the UI, and an interactive [Storybook](https://diorama24.live/storybook/).
- **Explore & TV Monitor Surfaces:** Pan, zoom, rotate (`Shift+drag` or two fingers), inspect any ship/aircraft/train/bus, browse the Spotted collection modal across every domain, or switch to full-screen TV Mode.
- **English & Korean (`?lang=ko`):** Strict TypeScript message key parity across all 24 hubs.

## Quickstart

Use Node.js 22 (matching CI). No API key is needed to explore the bundled scene geometry and recorded samples locally.

```bash
git clone https://github.com/dokdo2013/livediorama.git
cd livediorama
npm install
npm exec vite -- --host 127.0.0.1
```

Open the local URL printed by Vite. Try `/?view=world`, `/?scene=incheon-airport`, `/?scene=zurich-hb`, or `/?lang=ko`. Live `/api/*` routes are served by Cloudflare Pages Functions in deployment (`https://diorama24.live`).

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

```text
DESIGN.md              Cartographic Diorama Instrument design specification
src/
  domains/             Maritime / Rail / Transit / Aviation metadata and types
  regions/             15 localized regional vehicle, road, and roof style packs
  types/               Shared TypeScript contracts
  core/                Projection, tilted house camera, timezones, entity stores, traffic demand
  adapters/            Viewport API client, AIS, ADS-B, FlightAware, live rail, traffic, weather
  scenes/              24-hub registry, event feed, TV director, app controller
  renderer/            Canvas 2D harbor/urban/airport layers, WebGL .ldm sprites, atmosphere, world atlas
  design-system/       Tokens, SVG icons, primitives, HUD patterns, cross-domain modals
  i18n/                English and Korean message catalogs
public/
  models/              39 compiled real-scale 3D .ldm models
  scenes/              Compiled OSM maps and scene samples for 24 global hubs
  data/                World atlas geometry
functions/
  _middleware.js       Viewport-only HMAC session cookie + HTMLRewriter token injection
  api/                 Guarded, edge-cached proxies (ais, flights, rail, traffic, weather, berths, track)
tools/models/          Blender Python scripts to rebuild public/models/*.ldm
scripts/               Unified data-driven OSM compilers (airport, maritime, urban)
stories/               Storybook components and Theme x Locale Matrix
tests/                 Vitest core, UI contract, model, and data-schema checks
```

## Contributing and community

Start with [CONTRIBUTING.md](./CONTRIBUTING.md), propose a new hub through the [issue forms](https://github.com/dokdo2013/livediorama/issues/new/choose), and follow our [Code of Conduct](./CODE_OF_CONDUCT.md). Report vulnerabilities privately using [SECURITY.md](./SECURITY.md).

## License and attribution

Three separate sets of terms apply. See [LICENSE-ASSETS.md](./LICENSE-ASSETS.md) for scope and contributor requirements.

1. **Source code: [MIT](./LICENSE).** Preserve the copyright and permission notice when reusing code.
2. **Original scene visuals and localization copy: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).** Credit LiveDiorama contributors, link the license, indicate changes, and share adaptations under the same license.
3. **External data: upstream terms apply.** Map geometry credits © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL).

### Live data sources and attribution

Per-hub status of every feed in production (24 rows, what is live, timetable or simulated and why): [docs/hub-feed-status.md](./docs/hub-feed-status.md).

API keys are read only from Cloudflare Pages environment variables. When a key is absent, the matching feed falls back honestly (`live: false` or `route: null`); nothing is fabricated. Every `/api/*` route stays behind the same-origin, HMAC-cookie, scene-allowlist barrier.

- **Aircraft positions:** [adsb.fi](https://adsb.fi), [adsb.lol](https://adsb.lol), [airplanes.live](https://airplanes.live) (15 s). Because these feeds refuse Cloudflare Workers egress, an HMAC-signed relay on an always-on host (`ops/adsb-relay/relay.py`, `RELAY_URL` / `RELAY_SECRET`, both secret_text because `wrangler.toml` makes Pages ignore plain-text dashboard vars) fetches `adsb.fi` for the 8 airport scenes only, at most 1 request per second with a 10 s cache.
- **Flight origin and destination:** the community [VRS standing data](https://github.com/vradarserver/standing-data) route table (CC0), one file per callsign as served by [adsb.lol](https://github.com/adsblol/vrs-standing-data). It is not schedule data (flight numbers get reused), so a route is kept only when the aircraft's live position, track and climb or descent fit one of its legs, and the card labels it as a community route database. Cached 12 h per callsign ($0).
- **Flight gates, times, and status:** [FlightAware AeroAPI](https://www.flightaware.com/commercial/aeroapi/) (`FLIGHTAWARE_API_KEY`); where it matches, its route replaces the community one. Airport boards are cached for 2 h and per-callsign lookups for 2 h, with at most 3 lookups per poll and 180 per day, callsigns without a community route first. The worst-case month is $89.90 against the $100 Standard minimum (the calculation is in `functions/api/_flightaware.js`). Data courtesy of FlightAware.
- **Maritime AIS & Berths:** [Open Waters AIS](https://openwaters.io/ais/) & [AISHub](https://www.aishub.net); official Busan New Port berth schedules (PNIT, PNC, HPNT, BNCT); [Transport for NSW Open Data](https://opendata.transport.nsw.gov.au) Sydney Ferries GTFS-RT vehicle positions (`TFNSW_API_KEY`, CC BY 4.0), merged with AIS without inventing MMSIs.
- **Road flow:** [TomTom Traffic Flow](https://developer.tomtom.com/traffic-api) (`TOMTOM_API_KEY`) with nearby-arterial probes when the scene centre is not a road. For Seoul Station and the Express Bus Terminal, LiveDiorama uses Seoul TOPIS link speeds from the [Seoul Open Data Plaza](https://data.seoul.go.kr) TrafficInfo API (`SEOUL_OPENAPI_KEY`). For Busan (and as a Seoul fallback), it uses the [Korea National ITS](https://www.its.go.kr/opendata/) trafficInfo API (`ITS_API_KEY`). London uses the [TfL](https://tfl.gov.uk) Road API. Tokyo Station and Shinjuku use vehicle counts from Japan's [MLIT Traffic Volume API](https://www.jartic-open-traffic.org/) (keyless, operated by JARTIC, about 20 minutes behind real time): only road-vehicle density follows the measured volume against the same counters' typical volume for that hour; speed stays simulated. 交通量API（国土交通省）機能による交通量(参考値)を加工して作成。このサービスは、交通量API機能を使用していますが、サービスの内容は国土交通省によって保証されたものではありません。
- **Rail:** SBB / `transport.opendata.ch`, TfL Live Arrivals, MTA GTFS-RT (Subway, Metro-North & LIRR), Realtime Trains (`RTT_API_TOKEN`, St Pancras and King's Cross), Seoul Open Data Plaza realtime subway arrivals (`SEOUL_API_KEY`), the KORAIL official timetable via MOLIT TAGO train info (`DATA_GO_KR_KEY`, labelled as timetable, not live), and ODPT Tokyo (`ODPT_API_KEY`, approved 2026-12-17: Tokyo Metro publishes no train positions, so Marunouchi stays a labelled simulation; the station shows live Toei Subway trains at Otemachi/Nihombashi and the live Toei Bus count).
- **Weather & Marine Sea State:** [NOAA / Aviation Weather Center](https://aviationweather.gov/) METAR fused with [Open-Meteo](https://open-meteo.com/) 15-minute hyperlocal weather and live marine wave height / sea temperature.

LiveDiorama is a visualization, not a navigation or operational dispatch tool. Schedule-derived entries and recorded samples must not be treated as current measured positions.
