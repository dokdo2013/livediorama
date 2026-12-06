#!/usr/bin/env python3
"""Generate realistic 4-runway arrival, departure, and taxiway flight paths for
LiveDiorama Scene 5: Incheon International Airport (RKSI / ICN), aligned precisely
to the compiled OSM runway centerlines (15L/33R, 15R/33L, 16L/34R, 16R/34L)."""
import datetime
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
map_path = ROOT / "public/scenes/incheon-airport/data/map-osm.json"
m = json.loads(map_path.read_text(encoding="utf-8"))

runways = {r["ref"]: (r["pts"][0], r["pts"][-1]) for r in m["layers"]["runways"] if r.get("ref")}


def lerp(a, b, t):
    return [round(a[0] + (b[0] - a[0]) * t, 5), round(a[1] + (b[1] - a[1]) * t, 5)]


def make_arrival(ref, reverse=False):
    """Final approach (600m -> touchdown -> rollout -> taxi exit)."""
    p0, p1 = runways[ref]
    if reverse:
        p0, p1 = p1, p0
    # Approach from before p0, touch down around 12%, roll out to 72%
    return [
        [*lerp(p0, p1, -1.15), 520],
        [*lerp(p0, p1, -0.65), 290],
        [*lerp(p0, p1, -0.25), 110],
        [*lerp(p0, p1, 0.05), 14],
        [*lerp(p0, p1, 0.16), 0],
        [*lerp(p0, p1, 0.55), 0],
        [*lerp(p0, p1, 0.78), 0],
    ]


def make_departure(ref, reverse=False):
    """Line up -> takeoff roll -> liftoff -> initial climb (0m -> 680m)."""
    p0, p1 = runways[ref]
    if reverse:
        p0, p1 = p1, p0
    return [
        [*lerp(p0, p1, 0.04), 0],
        [*lerp(p0, p1, 0.35), 0],
        [*lerp(p0, p1, 0.62), 0],
        [*lerp(p0, p1, 0.85), 55],
        [*lerp(p0, p1, 1.25), 240],
        [*lerp(p0, p1, 1.75), 520],
        [*lerp(p0, p1, 2.20), 780],
    ]


# Taxi routes along T1 / Concourse / T2 aprons
TAXI_T1_TO_33L = [
    [126.4495, 37.4508, 0],
    [126.4535, 37.4525, 0],
    [126.4575, 37.4545, 0],
    [126.4602, 37.4550, 0],
]

TAXI_T2_TO_34R = [
    [126.4342, 37.4660, 0],
    [126.4302, 37.4638, 0],
    [126.4355, 37.4560, 0],
    [126.4408, 37.4448, 0],
]

TAXI_CONCOURSE = [
    [126.4420, 37.4575, 0],
    [126.4465, 37.4588, 0],
    [126.4518, 37.4608, 0],
    [126.4555, 37.4585, 0],
]

flights = [
    {
        "id": "sim-kal081",
        "callsign": "KAL081",
        "aircraftType": "B77W",
        "airline": "Korean Air",
        "route": "ICN → JFK",
        "runway": "33L",
        "mode": "departure",
        "phaseOffset": 0.05,
        "speedKt": 165,
        "waypoints": make_departure("15R/33L", reverse=True),
    },
    {
        "id": "sim-kal002",
        "callsign": "KAL002",
        "aircraftType": "A388",
        "airline": "Korean Air",
        "route": "LAX → ICN",
        "runway": "33R",
        "mode": "arrival",
        "phaseOffset": 0.22,
        "speedKt": 148,
        "waypoints": make_arrival("15L/33R", reverse=True),
    },
    {
        "id": "sim-aar202",
        "callsign": "AAR202",
        "aircraftType": "A359",
        "airline": "Asiana Airlines",
        "route": "ICN → SFO",
        "runway": "34R",
        "mode": "departure",
        "phaseOffset": 0.41,
        "speedKt": 160,
        "waypoints": make_departure("16L/34R", reverse=False),
    },
    {
        "id": "sim-uae322",
        "callsign": "UAE322",
        "aircraftType": "A388",
        "airline": "Emirates",
        "route": "DXB → ICN",
        "runway": "34L",
        "mode": "arrival",
        "phaseOffset": 0.58,
        "speedKt": 150,
        "waypoints": make_arrival("16R/34L", reverse=False),
    },
    {
        "id": "sim-jja1104",
        "callsign": "JJA1104",
        "aircraftType": "B738",
        "airline": "Jeju Air",
        "route": "ICN → NRT",
        "runway": "33L",
        "mode": "departure",
        "phaseOffset": 0.72,
        "speedKt": 152,
        "waypoints": make_departure("15R/33L", reverse=True),
    },
    {
        "id": "sim-jna215",
        "callsign": "JNA215",
        "aircraftType": "B738",
        "airline": "Jin Air",
        "route": "KIX → ICN",
        "runway": "33R",
        "mode": "arrival",
        "phaseOffset": 0.85,
        "speedKt": 142,
        "waypoints": make_arrival("15L/33R", reverse=True),
    },
    {
        "id": "sim-twb661",
        "callsign": "TWB661",
        "aircraftType": "A333",
        "airline": "T'way Air",
        "route": "ICN → CDG",
        "runway": "34R",
        "mode": "departure",
        "phaseOffset": 0.14,
        "speedKt": 158,
        "waypoints": make_departure("16L/34R", reverse=False),
    },
    {
        "id": "sim-kal209",
        "callsign": "KAL209",
        "aircraftType": "B748",
        "airline": "Korean Air Cargo",
        "route": "ANC → ICN",
        "runway": "34L",
        "mode": "arrival",
        "phaseOffset": 0.33,
        "speedKt": 152,
        "waypoints": make_arrival("16R/34L", reverse=False),
    },
    {
        "id": "sim-aar701",
        "callsign": "AAR701",
        "aircraftType": "A321",
        "airline": "Asiana Airlines",
        "route": "T1 → RWY 33L",
        "runway": "Taxiway",
        "mode": "taxi",
        "phaseOffset": 0.18,
        "speedKt": 22,
        "waypoints": TAXI_T1_TO_33L,
    },
    {
        "id": "sim-kal901",
        "callsign": "KAL901",
        "aircraftType": "B789",
        "airline": "Korean Air",
        "route": "T2 → RWY 34R",
        "runway": "Taxiway",
        "mode": "taxi",
        "phaseOffset": 0.52,
        "speedKt": 22,
        "waypoints": TAXI_T2_TO_34R,
    },
    {
        "id": "sim-jja302",
        "callsign": "JJA302",
        "aircraftType": "B738",
        "airline": "Jeju Air",
        "route": "Concourse → RWY 33R",
        "runway": "Taxiway",
        "mode": "taxi",
        "phaseOffset": 0.77,
        "speedKt": 20,
        "waypoints": TAXI_CONCOURSE,
    },
    {
        "id": "sim-sia607",
        "callsign": "SIA607",
        "aircraftType": "A359",
        "airline": "Singapore Airlines",
        "route": "SIN → ICN",
        "runway": "33R",
        "mode": "arrival",
        "phaseOffset": 0.48,
        "speedKt": 146,
        "waypoints": make_arrival("15L/33R", reverse=True),
    },
    {
        "id": "sim-fdx5182",
        "callsign": "FDX5182",
        "aircraftType": "B77L",
        "airline": "Cargo",
        "route": "ICN → MEM",
        "runway": "34R",
        "mode": "departure",
        "phaseOffset": 0.66,
        "speedKt": 162,
        "waypoints": make_departure("16L/34R", reverse=False),
    },
    {
        "id": "sim-dlh713",
        "callsign": "DLH713",
        "aircraftType": "B748",
        "airline": "Lufthansa",
        "route": "ICN → FRA",
        "runway": "33L",
        "mode": "departure",
        "phaseOffset": 0.36,
        "speedKt": 166,
        "waypoints": make_departure("15R/33L", reverse=True),
    },
]

out = {
    "scene": "incheon-airport",
    "domain": "aviation",
    "recordedAt": datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).isoformat(),
    "attribution": "Airfield geometry © OpenStreetMap contributors; ICN 4-runway timetable replay + live ADS-B hybrid",
    "flights": flights,
}
out_path = ROOT / "public/scenes/incheon-airport/data/sample-flights.json"
out_path.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB, {len(flights)} sample flights)")
