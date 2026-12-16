# Hub feed status (production)

What each of the 24 hubs actually serves in production, measured from the `/api/*` answers of
https://diorama24.live on 2026-12-15 (KST). "Live" means a real-time feed; "timetable" an official
schedule; "simulated" a labelled simulation on OSM geometry (see [data-provenance.md](./data-provenance.md)).
Weather at every hub is NOAA METAR + Open-Meteo 15-minute values; ports add Open-Meteo Marine wave height
and sea temperature (river ports use the nearest sea cell and name it in the HUD).

| # | Hub | Status | Live / official feeds | Missing or simulated (and why) |
| :- | :- | :- | :- | :- |
| 1 | Incheon ICN | live | ADS-B (relay) + FlightAware gates, routes, types | Road: not applicable |
| 2 | San Francisco SFO | live | ADS-B + FlightAware | Road: not applicable |
| 3 | London Heathrow LHR | live | ADS-B + FlightAware | Road: not applicable |
| 4 | Dubai DXB | live | ADS-B + FlightAware | Road: not applicable |
| 5 | Tokyo Haneda HND | live | ADS-B + FlightAware | Road: not applicable |
| 6 | Paris CDG | live | ADS-B + FlightAware | Road: not applicable |
| 7 | Frankfurt FRA | live | ADS-B + FlightAware | Road: not applicable |
| 8 | New York JFK | live | ADS-B + FlightAware | Road: not applicable |
| 9 | Busan North Port | live | Open Waters AIS, BPT/HBCT berth schedules, Korea ITS road speed | TomTom does not cover Korea (ITS used instead) |
| 10 | Busan New Port | partial | PNIT/PNC/HPNT/BNCT berth schedules, Korea ITS road speed | AIS 0-7 ships: sparse public reception; shown as such, never filled with recorded ships |
| 11 | Rotterdam | live | Open Waters AIS, TomTom flow, marine @ Hoek van Holland | - |
| 12 | Singapore Strait | live | Open Waters AIS, TomTom flow | - |
| 13 | Los Angeles / Long Beach | live | Open Waters AIS, TomTom flow | - |
| 14 | Panama Canal | partial | Open Waters AIS | Road simulated: no live road feed covers Panama (TomTom 400, HERE, Mapbox, Mobility Database checked) |
| 15 | Hamburg | live | Open Waters AIS, TomTom flow, marine @ Cuxhaven | - |
| 16 | Sydney Harbour | live | Open Waters AIS + TfNSW Sydney Ferries GTFS-RT, TomTom flow | - |
| 17 | Hong Kong | live | Open Waters AIS, TomTom flow | - |
| 18 | Seoul Station | live | Seoul realtime subway arrivals, KORAIL timetable, Seoul TOPIS road speed | - |
| 19 | Tokyo Station | partial | Toei Bus live count at station stops, live Toei Subway trains at Otemachi/Nihombashi (ODPT, `ODPT_API_KEY` approved 2026-12-17), MLIT JARTIC road volume | JR and Marunouchi trains simulated: with the approved key Tokyo Metro odpt:Train answers an empty list (Tokyo Metro realtime is GTFS-RT Alert only) and JR has no open feed |
| 20 | Zurich HB | live | SBB / transport.opendata.ch, TomTom flow | - |
| 21 | New York Grand Central | live | MTA GTFS-RT (Subway, Metro-North, LIRR), TomTom flow | - |
| 22 | London St Pancras | live | Realtime Trains (Network Rail), TfL arrivals, TfL Road | - |
| 23 | Seoul Express Bus Terminal | live | TAGO arrival predictions + timetable, Seoul TOPIS | - |
| 24 | Busta Shinjuku | live | ODPT Toei Bus live + GTFS-JP timetable, MLIT JARTIC volume | - |

Every `/api/*` route answers 403 to direct requests and forged Referer/Origin headers and sends no
CORS header; paid feeds are merged behind the edge cache.
