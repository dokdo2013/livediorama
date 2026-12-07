#!/usr/bin/env python3
"""Landmark-level fixes for zurich-hb, tokyo-station and shinjuku-busta bundles.

Applies OpenStreetMap features the generic urban fetch does not carry, in place, on the
committed map-osm.json of each scene. Every addition names its OSM source; nothing is drawn
from imagination. Run from the repository root:

    python3 scripts/rail_landmarks_b.py [zurich] [tokyo] [busta]

Evidence and limits: docs/fidelity/zurich-hb.md, tokyo-station.md, shinjuku-busta.md.

- zurich-hb
  * Limmat river surface: multipolygon relation 1598599 (natural=water, water=river) was
    never read because the generic fetch only reads water *ways*. Clipped to the scene box.
  * Gleishalle platforms 3-18: multipolygon relations 5832469-5832475 and 5832585
    (railway=platform, ref 4;5 ... 18). Only platform 3 is a plain way.
  * Gleishalle roof: the OSM outline (building=roof, height=6) is one 4.4 ha slab. The real
    hall is six 17.8 m wide pitched roofs side by side plus the two 1997 outer roofs
    (de.wikipedia "Zürich Hauptbahnhof", Gleishalle). The slab is cut into one roof strip
    per platform, between the midlines of neighbouring platforms, ridge on the platform.
- tokyo-station
  * Imperial Palace moats and other water: natural=water ways/relations in the scene box.
  * Elevated tracks: the bundle keeps OSM layer on each track. Tracks on layer >= 1 and the
    platforms on them get an `elev` in metres (see ELEVATED_STOREY_M below).
- shinjuku-busta
  * Bus deck: way 137189956 (amenity=bus_station, layer=2, height=10, source:height=estimated)
    becomes a deck volume with its 4F boarding bays (Busta official floor map, 12 bays in
    areas A-D, ja.wikipedia "バスタ新宿").
  * Road and foot bridges over the rail cutting stay at street level (`lift: 0`).
"""
from __future__ import annotations

import json
import math
import os
import sys
import time
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import osm_urban_geometry as og  # noqa: E402

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), ".."))


def bundle_path(scene):
    return os.path.join(ROOT, "public", "scenes", scene, "data", "map-osm.json")


def load(scene):
    with open(bundle_path(scene), encoding="utf-8") as fh:
        return json.load(fh)


def roof_canopies(data):
    """OSM building=roof is an open canopy (platform roof), never a closed block."""
    n = 0
    for b in data["layers"]["buildings"]:
        if b.get("kind") == "roof" and not b.get("canopy") and not b.get("hallRoof"):
            b["canopy"] = True
            n += 1
    return n


def save(scene, data):
    n = roof_canopies(data)
    if n:
        print(f"{scene}: {n} building=roof outlines marked as canopies")
    # The compile record counts the buildings the scene ships; keep it true after the fixes.
    comp = data.setdefault("compile", {})
    n = len(data["layers"]["buildings"])
    if comp.get("buildings") != n:
        comp.setdefault("landmarkFixes", {}).setdefault("buildingsBeforeFixes", comp.get("buildings"))
        comp["buildings"] = n
    with open(bundle_path(scene), "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
        fh.write("\n")


# --------------------------------------------------------------------------------------
# Geometry helpers (local metres: x east, y north)
# --------------------------------------------------------------------------------------


class Local:
    def __init__(self, lon0, lat0):
        self.lon0, self.lat0 = lon0, lat0
        self.kx = 111320.0 * math.cos(math.radians(lat0))
        self.ky = 110574.0

    def m(self, p):
        return ((p[0] - self.lon0) * self.kx, (p[1] - self.lat0) * self.ky)

    def ll(self, q):
        return [round(self.lon0 + q[0] / self.kx, 6), round(self.lat0 + q[1] / self.ky, 6)]


def clip_halfplane(poly, nx, ny, c):
    """Keep the part of `poly` where nx*x + ny*y <= c (Sutherland-Hodgman, one edge)."""
    out = []
    n = len(poly)
    for i in range(n):
        a = poly[i]
        b = poly[(i + 1) % n]
        da = nx * a[0] + ny * a[1] - c
        db = nx * b[0] + ny * b[1] - c
        if da <= 0:
            out.append(a)
        if (da < 0 < db) or (db < 0 < da):
            t = da / (da - db)
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


def clip_rect(poly, x0, y0, x1, y1):
    for nx, ny, c in ((1, 0, x1), (-1, 0, -x0), (0, 1, y1), (0, -1, -y0)):
        poly = clip_halfplane(poly, nx, ny, c)
        if len(poly) < 3:
            return []
    return poly


def area(poly):
    a = 0.0
    for i, p in enumerate(poly):
        q = poly[(i + 1) % len(poly)]
        a += p[0] * q[1] - q[0] * p[1]
    return a / 2


def open_ring(pts):
    return pts[:-1] if len(pts) > 1 and pts[0] == pts[-1] else pts


def osm_get_xml(path, tries=4):
    for attempt in range(tries):
        try:
            return ET.fromstring(og._get(f"{og.OSM_API}/{path}", timeout=120))
        except Exception as exc:  # noqa: BLE001
            print(f"  retry {path}: {exc}")
            time.sleep(4 + attempt * 4)
    raise RuntimeError(f"OSM API {path} failed")


def relation_rings(rel_id):
    nodes, ways, relations = {}, {}, {}
    og.parse_osm(og.fetch_relation_full(rel_id), nodes, ways, relations)
    members, tags = relations[str(rel_id)]
    outers, inners = og.assemble_multipolygon(members, ways, nodes, eps=0.0)
    return tags, [o["pts"] for o in outers], [i["pts"] for i in inners]


def bbox_store(w0, s0, w1, s1, step=0.006):
    nodes, ways, relations = {}, {}, {}
    x = w0
    while x < w1 - 1e-9:
        y = s0
        while y < s1 - 1e-9:
            root = osm_get_xml(f"map?bbox={x:.5f},{y:.5f},{min(x + step, w1):.5f},{min(y + step, s1):.5f}")
            og.parse_osm(root, nodes, ways, relations)
            y += step
        x += step
    return nodes, ways, relations


# --------------------------------------------------------------------------------------
# Zurich
# --------------------------------------------------------------------------------------

ZRH_LIMMAT = 1598599
ZRH_PLATFORMS = [5832472, 5832473, 5832474, 5832475, 5832469, 5832470, 5832471, 5832585]


def zurich():
    data = load("zurich-hb")
    bb = data["bbox"]
    loc = Local((bb["minLon"] + bb["maxLon"]) / 2, (bb["minLat"] + bb["maxLat"]) / 2)
    L = data["layers"]
    prov = data.setdefault("compile", {}).setdefault("landmarkFixes", {})

    # 1. Limmat surface, clipped to the scene box (plus a margin so the edge is not visible).
    tags, outers, inners = relation_rings(ZRH_LIMMAT)
    x0, y0 = loc.m((bb["minLon"] - 0.002, bb["minLat"] - 0.002))
    x1, y1 = loc.m((bb["maxLon"] + 0.002, bb["maxLat"] + 0.002))
    L["water"] = [w for w in L.get("water", []) if w.get("source") != f"relation/{ZRH_LIMMAT}"]
    added = 0
    for ring in outers:
        poly = clip_rect([loc.m(p) for p in open_ring(ring)], x0, y0, x1, y1)
        if len(poly) >= 3 and abs(area(poly)) > 50:
            pts = [loc.ll(q) for q in poly]
            pts.append(pts[0])
            L["water"].append({"pts": pts, "closed": True, "name": tags.get("name", ""), "source": f"relation/{ZRH_LIMMAT}"})
            added += 1
    prov["limmat"] = {"relation": ZRH_LIMMAT, "rings": added, "inners": len(inners)}
    print(f"zurich: Limmat rings {added} (inner islands {len(inners)})")

    # 2. Gleishalle platforms (multipolygon relations).
    have = {p.get("source") for p in L.get("platforms", [])}
    centre_lines = []
    for rid in ZRH_PLATFORMS:
        tags, outers, _ = relation_rings(rid)
        if not outers:
            continue
        ring = max(outers, key=lambda r: abs(area([loc.m(p) for p in open_ring(r)])))
        src = f"relation/{rid}"
        if src not in have:
            L["platforms"].append({
                "pts": [[round(p[0], 6), round(p[1], 6)] for p in ring],
                "closed": True, "kind": "platform", "ref": tags.get("ref", ""), "name": "",
                "level": tags.get("level", "0"), "source": src,
            })
        centre_lines.append((tags.get("ref", ""), [loc.m(p) for p in open_ring(ring)]))
    # platform 3 is a plain way already in the bundle
    for p in L["platforms"]:
        if p.get("ref") == "3" and p.get("closed"):
            centre_lines.append(("3", [loc.m(q) for q in open_ring(p["pts"])]))
    print(f"zurich: platforms {len(centre_lines)}")

    # 3. Split the Gleishalle slab into one pitched roof per platform.
    slab_i = None
    for i, b in enumerate(L["buildings"]):
        if b.get("kind") == "roof" and b.get("height") == 6.0 and len(b["pts"]) >= 10:
            poly = [loc.m(p) for p in open_ring(b["pts"])]
            if abs(area(poly)) > 30000:
                slab_i = i
                break
    if slab_i is None:
        if any(b.get("hallRoof") for b in L["buildings"]):
            print("zurich: Gleishalle already split")
        else:
            raise RuntimeError("Gleishalle slab not found")
    else:
        slab = L["buildings"][slab_i]
        poly = [loc.m(p) for p in open_ring(slab["pts"])]
        if area(poly) < 0:
            poly.reverse()
        # Track axis: principal direction of the longest platform.
        ref, longest = max(centre_lines, key=lambda c: abs(area(c[1])))
        ux, uy = principal_axis(longest)
        vx, vy = -uy, ux
        # Across-track position of each platform's centre.
        across = sorted(
            (sum(vx * q[0] + vy * q[1] for q in pts) / len(pts), ref) for ref, pts in centre_lines
        )
        vs = [vx * q[0] + vy * q[1] for q in poly]
        vmin, vmax = min(vs), max(vs)
        bounds = [vmin - 1] + [(a[0] + b[0]) / 2 for a, b in zip(across, across[1:])] + [vmax + 1]
        strips = []
        for k, (v_c, ref) in enumerate(across):
            lo, hi = bounds[k], bounds[k + 1]
            piece = clip_halfplane(poly, vx, vy, hi)
            piece = clip_halfplane(piece, -vx, -vy, -lo) if len(piece) >= 3 else []
            if len(piece) < 3 or abs(area(piece)) < 200:
                continue
            us = [ux * q[0] + uy * q[1] for q in piece]
            u0, u1 = min(us), max(us)
            ridge = [loc.ll((ux * u0 + vx * v_c, uy * u0 + vy * v_c)), loc.ll((ux * u1 + vx * v_c, uy * u1 + vy * v_c))]
            pts = [loc.ll(q) for q in piece]
            pts.append(pts[0])
            strips.append({
                "pts": pts, "closed": True, "kind": "roof", "canopy": True, "height": 6.0,
                "name": "Gleishalle" if k else "Gleishalle",
                "hallRoof": {"ridge": ridge, "platform": ref, "width": round(hi - lo, 1)},
                "source": "way (Gleishalle roof outline), split per platform",
            })
        L["buildings"][slab_i:slab_i + 1] = strips
        prov["gleishalle"] = {"strips": len(strips), "platforms": [r for _, r in across]}
        print(f"zurich: Gleishalle strips {len(strips)}: {[s['hallRoof']['platform'] + ' ' + str(s['hallRoof']['width']) for s in strips]}")

    # 4. Bridges over the Limmat and the Sihl carry the streets at street level (no viaduct in the box).
    for b in L.get("bridges", []):
        b["lift"] = 0
    # 5. The \"Limmat River & Bahnhofquai\" chip goes on the river: midpoint of the Limmat polygon's
    # cross-section at the chip's latitude, nearest to the original point.
    lim = [w for w in L["water"] if w.get("source") == f"relation/{ZRH_LIMMAT}"]
    for lmk in data.get("landmarks", []):
        if lmk.get("id") != "zrh-limmat" or not lim:
            continue
        y = loc.m((lmk["lon"], lmk["lat"]))[1]
        best = None
        for w in lim:
            poly = [loc.m(p) for p in open_ring(w["pts"])]
            xs = []
            for i in range(len(poly)):
                a, b = poly[i], poly[(i + 1) % len(poly)]
                if (a[1] > y) != (b[1] > y):
                    xs.append(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]))
            xs.sort()
            x0 = loc.m((lmk["lon"], lmk["lat"]))[0]
            for i in range(0, len(xs) - 1, 2):
                mid = (xs[i] + xs[i + 1]) / 2
                if best is None or abs(mid - x0) < abs(best - x0):
                    best = mid
        if best is not None:
            lon, lat = loc.ll((best, y))
            prov["limmatLabel"] = {"from": [lmk["lon"], lmk["lat"]], "to": [lon, lat]}
            lmk["lon"], lmk["lat"] = lon, lat
            print(f"zurich: Limmat chip moved onto the river at {lon}, {lat}")
    save("zurich-hb", data)


def principal_axis(pts):
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    sxx = sum((p[0] - cx) ** 2 for p in pts)
    syy = sum((p[1] - cy) ** 2 for p in pts)
    sxy = sum((p[0] - cx) * (p[1] - cy) for p in pts)
    ang = 0.5 * math.atan2(2 * sxy, sxx - syy)
    return math.cos(ang), math.sin(ang)


# --------------------------------------------------------------------------------------
# Tokyo
# --------------------------------------------------------------------------------------

# One storey of the elevated station, used for layer=1 tracks and platforms. Approximation: the
# 1914 conventional platforms stand on the brick viaduct one floor above the street-level
# concourse (ja.wikipedia 東京駅, 在来線高架ホーム). No published deck height was found.
ELEVATED_STOREY_M = 7.0


def tokyo():
    data = load("tokyo-station")
    bb = data["bbox"]
    L = data["layers"]
    prov = data.setdefault("compile", {}).setdefault("landmarkFixes", {})
    loc = Local((bb["minLon"] + bb["maxLon"]) / 2, (bb["minLat"] + bb["maxLat"]) / 2)

    # 1. Water: moats (natural=water, water=moat) and rivers in the scene box.
    nodes, ways, relations = bbox_store(bb["minLon"], bb["minLat"], bb["maxLon"], bb["maxLat"], step=0.0048)
    water = []
    x0, y0 = loc.m((bb["minLon"] - 0.002, bb["minLat"] - 0.002))
    x1, y1 = loc.m((bb["maxLon"] + 0.002, bb["maxLat"] + 0.002))

    def is_water(tags):
        return (tags.get("natural") == "water" or tags.get("waterway") == "riverbank") and tags.get("tunnel") != "yes" \
            and tags.get("covered") != "yes" and not str(tags.get("layer", "0")).startswith("-")

    names = []
    for wid, (nds, tags) in ways.items():
        if not is_water(tags) or nds[0] != nds[-1]:
            continue
        pts = [nodes[n][:2] for n in nds if n in nodes]
        if len(pts) < 4:
            continue
        poly = clip_rect([loc.m(p) for p in open_ring(pts)], x0, y0, x1, y1)
        if len(poly) >= 3 and abs(area(poly)) > 30:
            ring = [loc.ll(q) for q in poly]
            ring.append(ring[0])
            water.append({"pts": ring, "closed": True, "name": tags.get("name", ""), "source": f"way/{wid}"})
            names.append(tags.get("name", ""))
    for rid, (members, tags) in relations.items():
        if not is_water(tags) or tags.get("type") != "multipolygon":
            continue
        try:
            _, outers, _ = relation_rings(rid)
        except Exception as exc:  # noqa: BLE001
            print(f"tokyo: water relation {rid} skipped: {exc}")
            continue
        for ring in outers:
            poly = clip_rect([loc.m(p) for p in open_ring(ring)], x0, y0, x1, y1)
            if len(poly) >= 3 and abs(area(poly)) > 30:
                r = [loc.ll(q) for q in poly]
                r.append(r[0])
                water.append({"pts": r, "closed": True, "name": tags.get("name", ""), "source": f"relation/{rid}"})
                names.append(tags.get("name", ""))
    L["water"] = water
    prov["water"] = {"features": len(water), "names": sorted({n for n in names if n})}
    print(f"tokyo: water {len(water)}: {sorted({n for n in names if n})}")

    # 2. Elevated tracks and the platforms standing on them.
    n_el = 0
    for t in L.get("surfaceTracks", []):
        lay = t.get("layer") or 0
        if lay >= 1 and t.get("kind") in ("rail", "light_rail", None, ""):
            t["elev"] = round(ELEVATED_STOREY_M * min(lay, 2), 1)
            n_el += 1
        else:
            t.pop("elev", None)
    elevated_segs = []
    for t in L.get("surfaceTracks", []):
        if t.get("elev"):
            pts = [loc.m(p) for p in t["pts"]]
            for a, b in zip(pts, pts[1:]):
                elevated_segs.append((a, b, t["elev"]))
    n_pf = 0
    for p in L.get("platforms", []):
        pts = [loc.m(q) for q in p["pts"]]
        best = 0.0
        for q in pts:
            for a, b, e in elevated_segs:
                if seg_dist(q, a, b) < 9:
                    best = max(best, e)
        if best > 0:
            p["elev"] = best
            n_pf += 1
        else:
            p.pop("elev", None)
    # Platform roofs over viaduct platforms stand on the deck: their eave is the deck plus 6 m.
    pf_polys = [([loc.m(q) for q in open_ring(p["pts"])], p["elev"]) for p in L.get("platforms", []) if p.get("elev")]
    n_roof = 0
    for b in L["buildings"]:
        if b.get("kind") != "roof" or b.get("part") or b.get("relation"):
            continue
        ring = [loc.m(q) for q in open_ring(b["pts"])]
        cx = sum(q[0] for q in ring) / len(ring)
        cy = sum(q[1] for q in ring) / len(ring)
        e = max((el for poly, el in pf_polys if any(math.hypot(q[0] - cx, q[1] - cy) < 60 for q in poly)), default=0)
        if e:
            b["height"] = e + 6.0
            b["canopy"] = True
            n_roof += 1
    prov["elevated"] = {"tracks": n_el, "platforms": n_pf, "storeyM": ELEVATED_STOREY_M, "platformRoofs": n_roof}
    print(f"tokyo: elevated tracks {n_el}, platforms {n_pf}, platform roofs on the deck {n_roof}")
    save("tokyo-station", data)


def seg_dist(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    l2 = dx * dx + dy * dy
    t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2))
    return math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)


# --------------------------------------------------------------------------------------
# Busta Shinjuku
# --------------------------------------------------------------------------------------

BUSTA_WAY = 137189956


def busta():
    data = load("shinjuku-busta")
    L = data["layers"]
    prov = data.setdefault("compile", {}).setdefault("landmarkFixes", {})
    root = osm_get_xml(f"way/{BUSTA_WAY}/full")
    nodes, ways, relations = {}, {}, {}
    og.parse_osm(root, nodes, ways, relations)
    nds, tags = ways[str(BUSTA_WAY)]
    pts = [list(nodes[n][:2]) for n in nds]
    L["buildings"] = [b for b in L["buildings"] if b.get("source") != f"way/{BUSTA_WAY}"]
    deck = {
        "pts": pts, "closed": True, "kind": "bus_station", "name": tags.get("name:en", "Busta Shinjuku"),
        "nameKo": tags.get("name:ko", ""), "height": float(tags.get("height", "10")), "busDeck": True,
        "source": f"way/{BUSTA_WAY}",
    }
    L["buildings"].insert(0, deck)
    # Bridges: the roads and footbridges here cross the rail cutting at street level (the station
    # area around Koshu-kaido is the street level; the tracks run below it), so none floats.
    for b in L.get("bridges", []):
        b["lift"] = 0
    prov["busDeck"] = {"way": BUSTA_WAY, "height": deck["height"], "heightSource": tags.get("source:height", "")}
    print(f"busta: deck {len(pts)} pts, h {deck['height']}")
    save("shinjuku-busta", data)


if __name__ == "__main__":
    which = sys.argv[1:] or ["zurich", "tokyo", "busta"]
    for w in which:
        {"zurich": zurich, "tokyo": tokyo, "busta": busta}[w]()
