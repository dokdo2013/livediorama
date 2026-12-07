#!/usr/bin/env python3
"""Strip invented identifiers from bundled scene samples (docs/data-provenance.md).

The airport, rail and bus sample generators (fetch_airport_scene.py, fetch_sfo_airport_osm.py,
build_incheon_airport_sample.py, build_seoul_station_sample.py, build_seoul_express_bus_sample.py,
fetch_urban_scene.py, fetch_tokyo_station_osm.py) lay simulated movements on real OSM geometry.
Their output used to carry made-up callsigns, airlines, routes, train and coach numbers. Run this
after any of them; it is idempotent and tests/provenance.test.ts fails until it has been run.

  python3 scripts/sanitize_samples.py            # every scene
  python3 scripts/sanitize_samples.py tokyo-station

- sample-flights.json: keeps runway, mode, airframe type and waypoints; drops callsign, airline,
  route and identifier-like ids.
- sample-trains.json / sample-buses.json: drops train and coach numbers, ids become
  <scene>-sim-<n>, source becomes "simulated".
- sample-replay.json: drops vessels that are not real AIS observations (placeholder or repeated
  MMSIs, ids that are not the MMSI).
"""
from __future__ import annotations

import collections
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCENES = ROOT / "public" / "scenes"

NO_RECORDING = (
    "No recorded AIS observations bundled for this port. Vessels come from the live Open Waters "
    "AIS feed only (docs/data-provenance.md)."
)
SIM_FLIGHTS = (
    "Airfield geometry © OpenStreetMap contributors. Simulated runway-pattern movements with no "
    "callsigns, shown only in Timelapse or when live ADS-B is unavailable."
)


def _write(path: Path, data: dict, raw: str) -> None:
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text + ("\n" if raw.endswith("\n") else ""), encoding="utf-8")


def strip_number(name: str) -> str:
    if "#" in name:  # "KTX #101", "LNER Azuma #1S10 (Edinburgh)", "Line 1 #S102"
        return re.sub(r"\s#\S+", "", name).strip()
    if "(" in name:  # "SBB S2 (Löwenstrasse B2)": line names, no service number
        return name.strip()
    n = re.sub(r"\s\d{1,4}[A-Z]?$", "", name)  # "Nozomi 21", "Yamanote Line 1102G", "노조미 21"
    n = re.sub(r"\s[A-Z]\d{2,4}$", "", n)  # "Marunouchi Line M17"
    return n.strip()


def sanitize_scene(scene_dir: Path) -> None:
    scene = scene_dir.name
    data_dir = scene_dir / "data"

    p = data_dir / "sample-flights.json"
    if p.exists():
        raw = p.read_text(encoding="utf-8")
        d = json.loads(raw)
        keep = ("aircraftType", "runway", "mode", "phaseOffset", "speedKt", "waypoints")
        d["flights"] = [
            {"id": f"{scene}-sim-{i + 1}", **{k: f[k] for k in keep if k in f}}
            for i, f in enumerate(d.get("flights", []))
        ]
        if d["flights"]:
            d["attribution"] = SIM_FLIGHTS
        _write(p, d, raw)

    for name, key in (("sample-trains.json", "trains"), ("sample-buses.json", "buses")):
        p = data_dir / name
        if not p.exists():
            continue
        raw = p.read_text(encoding="utf-8")
        d = json.loads(raw)
        for i, v in enumerate(d.get(key, [])):
            v["id"] = f"{scene}-sim-{i + 1}"
            had_dest = "(" in v.get("name", "")
            v["name"] = strip_number(v.get("name", ""))
            if v.get("nameKo"):
                v["nameKo"] = strip_number(v["nameKo"])
            if key == "trains" and v.get("nextStation") and not had_dest and "(" not in v["name"]:
                v["name"] = f"{v['name']} ({v['nextStation']})"
                if v.get("nameKo") and v.get("nextStationKo"):
                    v["nameKo"] = f"{v['nameKo']} ({v['nextStationKo']})"
            v.pop("trainNumber", None)
            v["source"] = "simulated"
        _write(p, d, raw)

    p = data_dir / "sample-replay.json"
    if p.exists():
        raw = p.read_text(encoding="utf-8")
        d = json.loads(raw)
        vessels = d.get("vessels", [])
        counts = collections.Counter(v.get("mmsi") for v in vessels)
        real = [
            v
            for v in vessels
            if v.get("mmsi")
            and str(v.get("id")) == str(v.get("mmsi"))
            and counts[v.get("mmsi")] == 1
            and not 350000000 <= int(v.get("mmsi")) < 351000000
        ]
        if len(real) != len(vessels):
            d["vessels"] = real
            if not real:
                d["attribution"] = NO_RECORDING
            _write(p, d, raw)


def main() -> None:
    targets = sys.argv[1:] or sorted(p.name for p in SCENES.iterdir() if (p / "data").is_dir())
    for scene in targets:
        sanitize_scene(SCENES / scene)
        print(f"[{scene}] sanitized")


if __name__ == "__main__":
    main()
