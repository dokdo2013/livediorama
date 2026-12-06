#!/usr/bin/env python3
"""Record a real snapshot + 6h historical tracks from Open Waters AIS
for Busan North Port so LiveDiorama works offline / without API keys / in timelapse mode."""
import json
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

BBOX = "35.055,129.015,35.135,129.135"
UA = "LiveDiorama/0.1 (https://diorama24.live; open-source)"

def fetch_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))

print("Fetching live snapshot for Busan North Port...")
snap = fetch_json(f"https://ais.openwaters.io/v1/vessels?bbox={BBOX}&max_age=24h")
features = snap.get("features", [])
print(f"Total features in 24h window: {len(features)}")

# Prioritize moving vessels, large ships, passenger ferries, tugs, and recent updates
def score(f):
    p = f.get("properties", {})
    s = 0
    sog = p.get("sog") or 0
    if sog > 0.5:
        s += 500
    if (p.get("length") or 0) >= 80:
        s += 200
    if p.get("name"):
        s += 100
    if p.get("seen", "") >= "2026-12-06T08:00:00Z":
        s += 150
    return (s, p.get("seen", ""))

features.sort(key=score, reverse=True)
selected = features[:35]

vessels = []
for idx, f in enumerate(selected):
    p = f.get("properties", {})
    coords = f.get("geometry", {}).get("coordinates", [0, 0])
    mmsi = p.get("mmsi")
    track_pts = []
    # Fetch real 6h track for top 18 vessels (polite pacing)
    if idx < 18 and mmsi:
        try:
            tr = fetch_json(f"https://ais.openwaters.io/v1/vessels/{mmsi}/track?window=6h")
            tcoords = tr.get("geometry", {}).get("coordinates") or []
            if isinstance(tcoords, list) and len(tcoords) >= 2:
                # Keep up to 48 evenly spaced points
                step = max(1, len(tcoords) // 48)
                track_pts = [
                    [round(c[0], 5), round(c[1], 5)]
                    for i, c in enumerate(tcoords)
                    if i == 0 or i == len(tcoords) - 1 or i % step == 0
                ]
            time.sleep(0.15)
        except Exception as e:
            pass

    vessels.append({
        "id": str(mmsi),
        "mmsi": mmsi,
        "imo": p.get("imo"),
        "name": (p.get("name") or f"VESSEL {mmsi}").strip(),
        "callsign": (p.get("callsign") or "").strip(),
        "flag": p.get("flag") or "",
        "shipType": p.get("type") or 0,
        "length": p.get("length") or 0,
        "beam": p.get("beam") or 0,
        "draught": p.get("draught") or 0,
        "destination": (p.get("destination") or "").strip(),
        "navStatus": p.get("nav_status"),
        "lon": round(coords[0], 5),
        "lat": round(coords[1], 5),
        "sog": round(p.get("sog") or 0, 1),
        "cog": round(p.get("cog") or 0, 1) if p.get("cog") is not None else None,
        "heading": p.get("heading"),
        "seen": p.get("seen"),
        "track": track_pts,
    })

# Also capture live weather METAR RKPK
weather = None
try:
    metar = fetch_json("https://aviationweather.gov/api/data/metar?ids=RKPK&format=json")
    if metar:
        m = metar[0]
        weather = {
            "station": "RKPK",
            "tempC": m.get("temp"),
            "windDir": m.get("wdir"),
            "windKt": m.get("wspd"),
            "visib": m.get("visib"),
            "wx": m.get("wxString") or "",
            "raw": m.get("rawOb") or "",
        }
except Exception:
    pass

out = {
    "scene": "busan-north-port",
    "recordedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "bbox": {"minLat": 35.055, "minLon": 129.015, "maxLat": 35.135, "maxLon": 129.135},
    "attribution": "Vessel positions: Open Waters AIS (https://openwaters.io/ais/) & AISHub (https://www.aishub.net). Weather: NOAA/AWC METAR RKPK.",
    "weather": weather,
    "vessels": vessels,
}

out_path = Path(__file__).resolve().parent.parent / "public/scenes/busan-north-port/data/sample-replay.json"
out_path.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
with_tracks = sum(1 for v in vessels if len(v["track"]) >= 2)
print(f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB) - {len(vessels)} vessels, {with_tracks} with real 6h tracks")
