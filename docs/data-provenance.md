# Data provenance

Every moving thing LiveDiorama draws belongs to one of four provenance classes. The UI shows
the class on the scene panel (one badge and one line per layer) and on every entity card
(a badge under the subtitle plus a "Source" row).

| Class | Badge (en / ko) | Meaning |
| --- | --- | --- |
| live | Live / 실시간 | Position or arrival from a real-time feed (AIS, ADS-B, GTFS-RT, station arrivals) |
| official-timetable | Timetable (official) / 공식 시간표 | Official schedule with no live position (terminal berth allocation) |
| recorded | Recorded (not live) / 녹화 (실시간 아님) | Real AIS observations captured earlier and bundled with the scene |
| synthetic | Simulated (no live feed) / 시뮬레이션 (실시간 피드 없음) | Drawn by the diorama on real OSM geometry; no live position behind it |

## Rules

1. **Live is the default** in every scene. The 6h Timelapse plays only when the user picks it.
2. **No mixing.** Where a live feed covers a layer and delivers data, synthetic or recorded
   entities of that layer are not drawn next to live ones:
   - Airports: simulated runway-pattern aircraft appear only when live ADS-B returns no
     aircraft or fails (or in Timelapse). One live aircraft hides all of them.
   - Ports: the bundled recorded AIS snapshot appears only while live AIS has no vessel in
     view (or in Timelapse), frozen where it was observed.
   - Rail: a line the live feed covers (`LIVE_RAIL_COVERAGE` in `src/adapters/live-rail.ts`)
     shows only live trains while the feed delivers. Live trains are placed only on the OSM
     track of their own line; a train with no matching corridor is not drawn on another
     line's track. Lines without a feed keep their simulated vehicle, labelled as such.
3. **Fallbacks are labelled** on the scene panel, the status badge, the HUD log and the
   entity card.
4. **No invented identifiers.** Simulated aircraft have no callsign, airline, route or ICAO24
   (card title "Simulated aircraft"). Simulated trains and coaches have no train or coach
   number (ids are `<scene>-sim-<n>`). Bundled AIS snapshots contain only real observations
   (real MMSI); generators no longer pad a quiet capture with invented ships.
   `scripts/sanitize_samples.py` enforces this and `tests/provenance.test.ts` fails otherwise.
5. **Road vehicles** (`AmbientTraffic`) are always simulated: no open feed gives individual
   vehicle positions. Only their speed and density follow measured road flow from
   `/api/traffic` (TomTom Traffic Flow, Seoul TOPIS, Korea National ITS) where it is live;
   elsewhere a typical time-of-day curve. The panel says which.
6. Weather (`/api/weather`, METAR + Open-Meteo) is live in every scene.

## Audit (2026-12-07, 25 scenes)

Feed status measured on production 2026-12-07 09:00 KST. "Fallback" = what is drawn when that
feed is empty or failing; never drawn together with live entities of the same layer.

### Airports (8 + GRU): aircraft

| Scene | live | official-timetable | synthetic (fallback only) |
| --- | --- | --- | --- |
| incheon-airport | ADS-B + FlightAware route | none | 14 runway-pattern movements, no identifiers |
| san-francisco-airport | ADS-B + FlightAware route | none | 12 |
| london-heathrow | ADS-B + FlightAware route | none | 10 |
| dubai-airport | ADS-B + FlightAware route | none | 10 |
| tokyo-haneda | ADS-B + FlightAware route | none | 11 |
| paris-cdg | ADS-B + FlightAware route | none | 10 |
| frankfurt-airport | ADS-B + FlightAware route | none | 9 |
| new-york-jfk | ADS-B + FlightAware route | none | 9 |
| singapore-changi | ADS-B + FlightAware route | none | none (live only) |
| sao-paulo-gru | ADS-B + FlightAware route | none | none (live only) |

Airports draw no road vehicles.

### Ports (9 + Yangshan): vessels and road vehicles

| Scene | live | official-timetable | recorded (fallback only) | synthetic |
| --- | --- | --- | --- | --- |
| busan-north-port | Open Waters AIS | BPT (Sinseondae/Gamman) + Hutchison Ports Busan berth schedules | 35 real AIS observations | road vehicles |
| busan-new-port | Open Waters AIS | PNIT/PNC/HPNT/BNCT berth schedule (15 calls) | 10 real AIS observations | road vehicles |
| rotterdam-port | Open Waters AIS | none | 70 real AIS observations | road vehicles |
| sydney-harbour | Open Waters AIS + TfNSW ferries GTFS-RT | none | none | road vehicles |
| singapore-strait | Open Waters AIS | none | none | road vehicles |
| port-of-los-angeles | Open Waters AIS | none | none | road vehicles |
| panama-canal | Open Waters AIS | none | none | road vehicles (time-of-day curve) |
| hamburg-port | Open Waters AIS | none | none | road vehicles |
| hong-kong-port | Open Waters AIS | none | none | road vehicles |
| shanghai-yangshan | none: no public AIS receiver covers the area (0 vessels over 24 h, wide bbox) | none | none | road vehicles |

When live AIS has no vessel and no recorded snapshot exists, no ships are drawn and the panel
says so ("No live data"). Scenes in `NO_PUBLIC_AIS_COVERAGE` (`src/adapters/openwaters-ais.ts`,
currently shanghai-yangshan) say "No AIS coverage: the public AIS receiver network does not
cover this area" instead. Sample ships are never used to fill an empty harbour.

Removed: 54 invented vessels (placeholder MMSI 350000000 + n) in hamburg-port, hong-kong-port,
panama-canal, port-of-los-angeles, singapore-strait and sydney-harbour.

### Rail hubs (5): trains and road vehicles

| Scene | live (feed, lines) | synthetic (labelled) |
| --- | --- | --- |
| seoul-station | Seoul real-time subway: Line 1, Line 4, AREX, GTX-A | KTX, KTX-Cheongryong, KTX-Sancheon, KTX-Eum, ITX-Saemaeul, ITX-Maeum, Mugunghwa (no open KORAIL position feed); road vehicles |
| zurich-hb | SBB stationboard: all lines | only while the feed is down; road vehicles |
| new-york-gct | MTA GTFS-RT: Metro-North, subway 4/5/6/7 | LIRR (not in the feed); road vehicles |
| london-st-pancras | Realtime Trains (St Pancras International): Eurostar, Southeastern HS1, EMR, Thameslink; TfL arrivals: Victoria, Piccadilly | LNER (runs from King's Cross, not queried); road vehicles |
| tokyo-station | ODPT Tokyo Metro: Marunouchi (API key pending, 0 trains) | Shinkansen and JR lines; Marunouchi while ODPT is empty; road vehicles (time-of-day curve) |

Live train positions along the track are estimated from the feed's ETA; the card says so.

### Bus terminals (2): coaches and road vehicles

| Scene | live | synthetic (labelled) |
| --- | --- | --- |
| seoul-express-bus | MOLIT TAGO ExpBusArrInfo arrival predictions (12 origins into Seoul Gyeongbu / Honam), TAGO ExpBusInfo official departure timetable | 16 sample coaches only while /api/buses is unreachable; road vehicles |
| shinjuku-busta | ODPT public odpt:Bus Toei Bus positions on routes ending/starting at Shinjuku Sta. West Exit; GTFS-JP Kochi Ekimae Kanko highway bus timetable (CC BY 4.0, the only open feed with a Busta Shinjuku stop) | 8 sample coaches only while /api/buses is unreachable; road vehicles (time-of-day curve) |

Official bus records carry the absolute time of their terminal event (predicted arrival or scheduled
departure); the coach is placed on an OSM road (TAGO, GTFS-JP) or the official ODPT route line around
that time. Keio, JR Bus Kanto, Willer and the other Busta operators publish no open timetable or
realtime data (gtfs-data.jp catalogue checked 2026-12-07), so their coaches are not shown.

Removed identifiers: 85 invented flight callsigns with airlines and routes, train numbers
(KTX #101, Nozomi 21, Yamanote 1102G, LNER #1S10, ...) and coach numbers (#101 ...).
