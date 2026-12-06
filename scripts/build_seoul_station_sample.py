#!/usr/bin/env python3
"""Generate realistic multi-level sample train replay data for Seoul Station (v0.4 Rail foundation)
using the compiled OSM surface and underground railway polylines."""
import datetime
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
map_path = ROOT / "public/scenes/seoul-station/data/map-osm.json"
m = json.loads(map_path.read_text(encoding="utf-8"))

def pick_longest(tracks, count, min_pts=6):
    ranked = sorted(
        [t for t in tracks if len(t["pts"]) >= min_pts],
        key=lambda t: len(t["pts"]),
        reverse=True,
    )
    return ranked[:count]

surf = pick_longest(m["layers"]["surfaceTracks"], 8)
sub = pick_longest(m["layers"]["subwayTracks"], 6)

trains = []
surface_specs = [
    ("ktx-101", "KTX", "101", 20, "Busan", 0, 26.0),
    ("ktx-104", "KTX", "104", 20, "Haengsin", 0, 24.0),
    ("ktx-san-407", "KTX-Sancheon", "407", 10, "Mokpo", 0, 22.0),
    ("itx-1005", "ITX-Saemaeul", "1005", 6, "Daejeon", 0, 18.0),
    ("ktx-eum-703", "KTX-Eum", "703", 6, "Gangneung", 0, 20.0),
    ("mugunghwa-1211", "Mugunghwa", "1211", 7, "Busan", 0, 15.0),
]

for idx, (tid, line, num, cars, dest, lvl, speed) in enumerate(surface_specs):
    if idx >= len(surf):
        break
    pts = surf[idx]["pts"]
    if idx % 2 == 1:
        pts = list(reversed(pts))
    trains.append({
        "domain": "rail",
        "id": tid,
        "name": f"{line} #{num}",
        "lineCode": line,
        "trainNumber": num,
        "cars": cars,
        "level": lvl,
        "altitudeM": 0,
        "nextStation": dest,
        "speedMps": speed,
        "source": "gtfs_rt",
        "track": pts,
    })

sub_specs = [
    ("metro-1-s102", "Line 1", "S102", 10, "Incheon", -1, 14.0),
    ("metro-4-s415", "Line 4", "S415", 10, "Oido", -1, 14.0),
    ("arex-a204", "AREX Express", "A204", 6, "Incheon Airport T2", -2, 22.0),
    ("gtxa-g011", "GTX-A", "G011", 8, "Unjeong Central", -3, 30.0),
]

for idx, (tid, line, num, cars, dest, lvl, speed) in enumerate(sub_specs):
    if idx >= len(sub):
        break
    pts = sub[idx]["pts"]
    if idx % 2 == 1:
        pts = list(reversed(pts))
    trains.append({
        "domain": "rail",
        "id": tid,
        "name": f"{line} #{num}",
        "lineCode": line,
        "trainNumber": num,
        "cars": cars,
        "level": lvl,
        "altitudeM": lvl * 12,
        "nextStation": dest,
        "speedMps": speed,
        "source": "gtfs_rt",
        "track": pts,
    })

out = {
    "scene": "seoul-station",
    "domain": "rail",
    "recordedAt": datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).isoformat(),
    "attribution": "Track geometry © OpenStreetMap contributors; sample timetable schedule for v0.4 rail blueprint",
    "trains": trains,
}
out_path = ROOT / "public/scenes/seoul-station/data/sample-trains.json"
out_path.write_text(json.dumps(out, indent=2, ensure_ascii=False), encoding="utf-8")
print(f"Wrote {out_path} ({len(trains)} multi-level trains: L0={sum(1 for t in trains if t['level']==0)}, underground={sum(1 for t in trains if t['level']<0)})")
