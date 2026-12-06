#!/usr/bin/env python3
"""Generate realistic multi-level train timetable & track data for Seoul Station
by stitching connected OSM railway segments right through the Seoul Station platforms."""
import datetime
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
map_path = ROOT / "public/scenes/seoul-station/data/map-osm.json"
m = json.loads(map_path.read_text(encoding="utf-8"))
BBOX = m["bbox"]
CENTER_LON, CENTER_LAT = 126.9707, 37.5547


def dist_m(a, b):
    dx = (a[0] - b[0]) * 88000.0
    dy = (a[1] - b[1]) * 111000.0
    return math.hypot(dx, dy)


def in_bbox(pt, pad=0.001):
    return (
        BBOX["minLon"] - pad <= pt[0] <= BBOX["maxLon"] + pad
        and BBOX["minLat"] - pad <= pt[1] <= BBOX["maxLat"] + pad
    )


def clip_track(pts):
    kept = [p for p in pts if in_bbox(p, pad=0.0005)]
    return kept if len(kept) >= 2 else []


def stitch_tracks(raw_tracks, max_gap_m=28.0):
    """Greedily stitch OSM track ways whose endpoints meet within max_gap_m."""
    segs = []
    for t in raw_tracks:
        pts = clip_track(t["pts"])
        if len(pts) >= 2:
            segs.append(pts)

    used = [False] * len(segs)
    chains = []

    # Sort longest first as seeds
    order = sorted(range(len(segs)), key=lambda i: sum(dist_m(segs[i][k], segs[i][k + 1]) for k in range(len(segs[i]) - 1)), reverse=True)

    for seed in order:
        if used[seed]:
            continue
        used[seed] = True
        chain = list(segs[seed])

        # Extend both ends
        for _ in range(16):
            best_i = -1
            best_mode = None
            best_d = max_gap_m
            for i in range(len(segs)):
                if used[i]:
                    continue
                s = segs[i]
                d_end_start = dist_m(chain[-1], s[0])
                if d_end_start < best_d:
                    best_d, best_i, best_mode = d_end_start, i, "append"
                d_end_end = dist_m(chain[-1], s[-1])
                if d_end_end < best_d:
                    best_d, best_i, best_mode = d_end_end, i, "append_rev"
                d_start_end = dist_m(chain[0], s[-1])
                if d_start_end < best_d:
                    best_d, best_i, best_mode = d_start_end, i, "prepend"
                d_start_start = dist_m(chain[0], s[0])
                if d_start_start < best_d:
                    best_d, best_i, best_mode = d_start_start, i, "prepend_rev"
            if best_i == -1:
                break
            used[best_i] = True
            s = segs[best_i]
            if best_mode == "append":
                chain.extend(s[1:])
            elif best_mode == "append_rev":
                chain.extend(list(reversed(s))[1:])
            elif best_mode == "prepend":
                chain = s[:-1] + chain
            elif best_mode == "prepend_rev":
                chain = list(reversed(s))[:-1] + chain
        chains.append(chain)
    return chains


def chain_metrics(pts):
    length = sum(dist_m(pts[i], pts[i + 1]) for i in range(len(pts) - 1))
    min_center_d = min(dist_m(p, [CENTER_LON, CENTER_LAT]) for p in pts)
    return length, min_center_d


def pick_station_chains(raw_tracks, count, max_center_m=650.0, min_len_m=450.0):
    chains = stitch_tracks(raw_tracks)
    scored = []
    for c in chains:
        length, min_d = chain_metrics(c)
        if length >= min_len_m and min_d <= max_center_m:
            scored.append((min_d * 0.6 - length * 0.25, length, min_d, c))
    scored.sort(key=lambda x: x[0])
    picked = [x[3] for x in scored[:count]]
    # Fallback if fewer than count pass strict radius
    if len(picked) < count:
        rest = sorted(
            [c for c in chains if c not in picked and chain_metrics(c)[0] >= 250.0],
            key=lambda c: chain_metrics(c)[1],
        )
        picked.extend(rest[: count - len(picked)])
    return picked


def find_station_stop_ratio(pts):
    """Find normalized 0..1 progress along track closest to Seoul Station concourse."""
    cum = [0.0]
    for i in range(len(pts) - 1):
        cum.append(cum[-1] + dist_m(pts[i], pts[i + 1]))
    total = cum[-1] or 1.0
    best_i = min(range(len(pts)), key=lambda i: dist_m(pts[i], [CENTER_LON, CENTER_LAT]))
    return round(max(0.15, min(0.85, cum[best_i] / total)), 3)


surf_chains = pick_station_chains(m["layers"]["surfaceTracks"], 10, max_center_m=550.0, min_len_m=420.0)
sub_chains = pick_station_chains(m["layers"]["subwayTracks"], 8, max_center_m=750.0, min_len_m=420.0)

surface_specs = [
    ("ktx-101", "KTX", "101", 20, "Busan", "부산", 0, 24.0, "Platform 3"),
    ("ktx-104", "KTX", "104", 20, "Haengsin", "행신", 0, 22.0, "Platform 4"),
    ("ktx-cheongryong-115", "KTX-Cheongryong", "115", 8, "Busan", "부산", 0, 26.0, "Platform 5"),
    ("ktx-san-407", "KTX-Sancheon", "407", 10, "Mokpo", "목포", 0, 21.0, "Platform 6"),
    ("ktx-eum-703", "KTX-Eum", "703", 6, "Gangneung", "강릉", 0, 20.0, "Platform 7"),
    ("itx-1005", "ITX-Saemaeul", "1005", 6, "Daejeon", "대전", 0, 17.0, "Platform 8"),
    ("itx-maeum-1122", "ITX-Maeum", "1122", 4, "Dongdaegu", "동대구", 0, 16.5, "Platform 9"),
    ("mugunghwa-1211", "Mugunghwa", "1211", 7, "Busan", "부산", 0, 15.0, "Platform 10"),
]

sub_specs = [
    ("metro-1-s102", "Line 1", "S102", 10, "Incheon", "인천", -1, 14.0, "B1 Track 1"),
    ("metro-1-s119", "Line 1", "S119", 10, "Soyosan", "소요산", -1, 14.0, "B1 Track 2"),
    ("metro-4-s415", "Line 4", "S415", 10, "Oido", "오이도", -1, 14.5, "B1 Track 3"),
    ("metro-4-s428", "Line 4", "S428", 10, "Jinjeop", "진접", -1, 14.5, "B1 Track 4"),
    ("arex-a204", "AREX Express", "A204", 6, "Incheon Airport T2", "인천공항T2", -2, 22.0, "B2 Express"),
    ("gtxa-g011", "GTX-A", "G011", 8, "Unjeong Central", "운정중앙", -3, 28.0, "B4 Deep"),
]

trains = []

for idx, (tid, line, num, cars, dest_en, dest_ko, lvl, speed, platform) in enumerate(surface_specs):
    pts = surf_chains[idx % len(surf_chains)]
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
        "nextStation": dest_en,
        "nextStationKo": dest_ko,
        "platform": platform,
        "speedMps": speed,
        "source": "schedule",
        "stopRatio": find_station_stop_ratio(pts),
        "phaseOffset": round((idx * 0.137) % 1.0, 3),
        "track": pts,
    })

for idx, (tid, line, num, cars, dest_en, dest_ko, lvl, speed, platform) in enumerate(sub_specs):
    pts = sub_chains[idx % len(sub_chains)]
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
        "nextStation": dest_en,
        "nextStationKo": dest_ko,
        "platform": platform,
        "speedMps": speed,
        "source": "schedule",
        "stopRatio": find_station_stop_ratio(pts),
        "phaseOffset": round(((idx + 3) * 0.173) % 1.0, 3),
        "track": pts,
    })

out = {
    "scene": "seoul-station",
    "domain": "rail",
    "recordedAt": datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).isoformat(),
    "attribution": "Track geometry © OpenStreetMap contributors; timetable-driven multi-level simulation",
    "trains": trains,
}
out_path = ROOT / "public/scenes/seoul-station/data/sample-trains.json"
out_path.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(
    f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB, {len(trains)} trains: "
    f"L0={sum(1 for t in trains if t['level']==0)}, underground={sum(1 for t in trains if t['level']<0)})"
)
for t in trains[:4]:
    length, min_d = chain_metrics(t["track"])
    print(f"  {t['name']}: {len(t['track'])} pts, len={length:.0f}m, closest_to_station={min_d:.0f}m, stopRatio={t['stopRatio']}")
