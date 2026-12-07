"""Shared OpenStreetMap geometry for the rail / transit scene compilers.

The first urban extractors read only ways, so every building whose tags live on a
multipolygon relation (Tokyo Station Marunouchi, Zurich HB, Grand Central, St Pancras)
was dropped, and `building:part` volumes (setbacks, crowns, domes) were lost. Underground
platforms and underground station polygons were also painted on the surface map.

This module carries the shared pieces:

* tile fetching (OSM API with Overpass mirror fallback and per-relation recovery),
* multipolygon assembly (outer / inner rings, member tag inheritance) that refuses
  incomplete or unclosed rings instead of silently closing them,
* `building:part` volumes as separate massing (never merged into the parent height),
* tag helpers for levels, underground tests, and height hints.

Everything is read-only: nothing here writes a scene bundle.
"""
import json
import math
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

UA = "LiveDiorama/0.9 (https://diorama24.live; open-source)"
OSM_API = "https://api.openstreetmap.org/api/0.6"
OVERPASS_MIRRORS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.osm.jp/api/interpreter",
)


class RingError(ValueError):
    """A ring that cannot be closed from real OSM nodes. Never closed silently."""


# --------------------------------------------------------------------------------------
# Fetching
# --------------------------------------------------------------------------------------


def parse_osm(root, nodes, ways, relations):
    """Merge one OSM XML document into the scene stores."""
    for el in root:
        if el.tag == "node":
            nid = el.attrib["id"]
            if nid in nodes:
                continue
            nodes[nid] = (
                round(float(el.attrib["lon"]), 5),
                round(float(el.attrib["lat"]), 5),
                {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"},
            )
        elif el.tag == "way":
            wid = el.attrib["id"]
            if wid in ways:
                continue
            ways[wid] = (
                [c.attrib["ref"] for c in el if c.tag == "nd"],
                {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"},
            )
        elif el.tag == "relation":
            rid = el.attrib["id"]
            if rid in relations:
                continue
            relations[rid] = (
                [(m.attrib["type"], m.attrib["ref"], m.attrib.get("role", "")) for m in el if m.tag == "member"],
                {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"},
            )


def _get(url, timeout=90, data=None):
    body = None
    headers = {"User-Agent": UA}
    if data is not None:
        body = urllib.parse.urlencode(data).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    req = urllib.request.Request(url, data=body, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def fetch_osm_bbox(w0, s0, w1, s1, log=print):
    """OSM API bbox document. Returns the parsed root (may raise)."""
    root = ET.fromstring(_get(f"{OSM_API}/map?bbox={w0:.5f},{s0:.5f},{w1:.5f},{s1:.5f}"))
    return root


def fetch_overpass_bbox(w0, s0, w1, s1, log=print):
    """Overpass mirror bbox document with full way geometry (`out body; >; out skel`)."""
    query = f"[out:xml][timeout:180];(node({s0:.5f},{w0:.5f},{s1:.5f},{w1:.5f});way({s0:.5f},{w0:.5f},{s1:.5f},{w1:.5f});relation({s0:.5f},{w0:.5f},{s1:.5f},{w1:.5f}););out body;>;out skel qt;"
    last = None
    for mirror in OVERPASS_MIRRORS:
        for attempt in range(2):
            try:
                raw = _get(mirror, timeout=200, data={"data": query})
                root = ET.fromstring(raw)
                if root.tag != "osm":
                    raise ValueError("Overpass returned a non-OSM document")
                log(f"    overpass mirror ok: {mirror}")
                return root
            except Exception as exc:  # noqa: BLE001 - any mirror/transport failure
                last = exc
                log(f"    overpass mirror failed {mirror} (try {attempt + 1}): {exc}")
                time.sleep(2 + attempt * 3)
    raise RuntimeError(f"every Overpass mirror failed for bbox {w0:.4f},{s0:.4f},{w1:.4f},{s1:.4f}: {last}")


def fetch_relation_full(rel_id, log=print):
    """Full geometry of one relation (`/relation/{id}/full`), through the API then Overpass."""
    for attempt in range(3):
        try:
            return ET.fromstring(_get(f"{OSM_API}/relation/{rel_id}/full", timeout=90))
        except urllib.error.HTTPError as exc:
            if exc.code == 429:
                time.sleep(6 * (attempt + 1))
                continue
            if exc.code == 404:
                raise
        except Exception:  # noqa: BLE001
            time.sleep(3 + attempt * 3)
    query = f"[out:xml][timeout:120];relation({rel_id});out body;>;out skel qt;"
    for mirror in OVERPASS_MIRRORS:
        try:
            raw = _get(mirror, timeout=180, data={"data": query})
            root = ET.fromstring(raw)
            if root.tag == "osm":
                return root
        except Exception:  # noqa: BLE001
            continue
    raise RuntimeError(f"relation {rel_id} geometry unavailable")


def fetch_tiles(scene_id, bbox, tiles, nodes, ways, relations, log=print):
    """Fetch `tiles` x `tiles` bbox tiles into the stores.

    The OSM API is the primary source. Rate limits (429) are retried with a longer backoff, dense
    tiles (400) are split 2x2. When a tile still fails it is read from an Overpass mirror *and*
    retried on the API later; the stores merge by element id, so a partial tile never shortens the
    scene. A tile that only ever arrives from one source is logged.
    """
    S, W, N, E = bbox
    tx, ty = tiles
    deferred = []

    def api(w0, s0, w1, s1, label, depth=0, attempt=0):
        try:
            return fetch_osm_bbox(w0, s0, w1, s1, log)
        except urllib.error.HTTPError as exc:
            if exc.code == 429 and depth < 4:
                wait_s = 8 * (depth + 1)
                log(f"  [{scene_id}] HTTP 429 on {label}, back off {wait_s}s")
                time.sleep(wait_s)
                return api(w0, s0, w1, s1, label, depth + 1, attempt)
            if exc.code == 400 and depth < 2:
                log(f"  [{scene_id}] tile {label} too dense, subdividing 2x2")
                mx, my = (w0 + w1) / 2, (s0 + s1) / 2
                for sub in ((w0, s0, mx, my), (mx, s0, w1, my), (w0, my, mx, s1), (mx, my, w1, s1)):
                    one(*sub, f"{label}.{depth}", depth + 1)
                return None
            raise
        except Exception:  # noqa: BLE001 - timeout / reset / malformed body
            if attempt < 1:
                time.sleep(10)
                return api(w0, s0, w1, s1, label, depth, attempt + 1)
            raise

    def one(w0, s0, w1, s1, label, depth=0):
        log(f"[{scene_id}] Fetching tile {label}...")
        try:
            root = api(w0, s0, w1, s1, label, depth)
        except Exception as exc:  # noqa: BLE001
            log(f"  [{scene_id}] OSM API failed on {label} ({exc}), using an Overpass mirror")
            parse_osm(fetch_overpass_bbox(w0, s0, w1, s1, log), nodes, ways, relations)
            deferred.append((w0, s0, w1, s1, label))
            return
        if root is not None:
            parse_osm(root, nodes, ways, relations)
        time.sleep(1.2)

    for iy in range(ty):
        for ix in range(tx):
            one(
                W + (E - W) * ix / tx,
                S + (N - S) * iy / ty,
                W + (E - W) * (ix + 1) / tx,
                S + (N - S) * (iy + 1) / ty,
                f"({ix + 1}/{tx},{iy + 1}/{ty})",
            )

    # Second pass for tiles that only came from a mirror: merge the API copy when it is finally
    # served, so a rate-limited first pass cannot leave the scene short of elements.
    for w0, s0, w1, s1, label in deferred:
        for attempt in range(3):
            try:
                time.sleep(15 + attempt * 20)
                parse_osm(fetch_osm_bbox(w0, s0, w1, s1, log), nodes, ways, relations)
                log(f"  [{scene_id}] merged the API copy of {label} on retry {attempt + 1}")
                break
            except Exception as exc:  # noqa: BLE001
                log(f"  [{scene_id}] API retry {attempt + 1} for {label} failed: {exc}")

    log(f"  [{scene_id}] store: {len(nodes)} nodes, {len(ways)} ways, {len(relations)} relations")


def ensure_relations(ids, nodes, ways, relations, log=print):
    """Fetch known landmark relations by id when the bbox tiles did not carry them."""
    added = []
    for rid in ids:
        rid = str(rid)
        if rid in relations:
            continue
        try:
            parse_osm(fetch_relation_full(rid, log), nodes, ways, relations)
            added.append(rid)
            time.sleep(0.4)
        except Exception as exc:  # noqa: BLE001
            log(f"  relation {rid} unavailable: {exc}")
    if added:
        log(f"  recovered {len(added)} relation(s): {', '.join(added)}")
    return added


# --------------------------------------------------------------------------------------
# Geometry
# --------------------------------------------------------------------------------------


def dp_simplify(pts, eps=0.000018):
    if len(pts) <= 3:
        return pts
    closed = pts[0] == pts[-1]
    work = pts[:-1] if closed else pts

    def perp(p, a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]
        if dx == 0 and dy == 0:
            return math.hypot(p[0] - a[0], p[1] - a[1])
        t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
        return math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))

    def rec(arr):
        if len(arr) <= 2:
            return arr
        md, idx = -1.0, 0
        for i in range(1, len(arr) - 1):
            d = perp(arr[i], arr[0], arr[-1])
            if d > md:
                md, idx = d, i
        if md > eps:
            return rec(arr[: idx + 1])[:-1] + rec(arr[idx:])
        return [arr[0], arr[-1]]

    if closed:
        far_i = max(range(1, len(work)), key=lambda i: math.hypot(work[i][0] - work[0][0], work[i][1] - work[0][1]))
        out = rec(work[: far_i + 1])[:-1] + rec(work[far_i:] + [work[0]])
        return out if len(out) >= 4 else pts
    return rec(work)


def resolve_pts(nodes, nds, eps=0.000018):
    pts = [list(nodes[n][:2]) for n in nds if n in nodes]
    if len(pts) < 2:
        return []
    return dp_simplify(pts, eps) if eps > 0 else pts


def rings_for_role(members, role, ways, nodes):
    """Stitch member ways of one role into closed rings. Raises RingError on bad input."""
    segs = []
    for mtype, ref, mrole in members:
        if mtype != "way" or mrole != role:
            continue
        way = ways.get(ref)
        if way is None:
            raise RingError(f"missing member way {ref}")
        nds = way[0]
        missing = [n for n in nds if n not in nodes]
        if missing:
            raise RingError(f"member way {ref} has {len(missing)} node(s) outside the fetch")
        segs.append(list(nds))
    rings = []
    pending = segs[:]
    while pending:
        ring = pending.pop(0)
        while ring[0] != ring[-1]:
            for i, cand in enumerate(pending):
                if ring[-1] == cand[0]:
                    pending.pop(i)
                    ring.extend(cand[1:])
                    break
                if ring[-1] == cand[-1]:
                    pending.pop(i)
                    ring.extend(list(reversed(cand))[1:])
                    break
            else:
                raise RingError(f"unclosed {role} ring")
        if len(set(ring)) < 3:
            raise RingError(f"degenerate {role} ring")
        rings.append(ring)
    return rings


def assemble_multipolygon(members, ways, nodes, eps=0.000018):
    """Outer and inner rings of a multipolygon relation as point lists."""
    outers = rings_for_role(members, "outer", ways, nodes)
    inners = rings_for_role(members, "inner", ways, nodes)
    # Some relations leave the role off the outer ways.
    if not outers:
        members_fixed = [(t, r, "outer" if ru == "" else ru) for t, r, ru in members]
        outers = rings_for_role(members_fixed, "outer", ways, nodes)
    return (
        [{"pts": dp_simplify([list(nodes[n][:2]) for n in r], eps), "closed": True} for r in outers],
        [{"pts": dp_simplify([list(nodes[n][:2]) for n in r], eps), "closed": True} for r in inners],
    )


def clip_ring_to_bbox(pts, bbox):
    """Sutherland-Hodgman clip of a closed lon/lat ring to the scene bbox (S, W, N, E).

    A canal or river area mapped as one long multipolygon runs far outside a scene; dropping the
    outside vertices would draw chords across the map, so the ring is clipped instead.
    """
    S, W, N, E = bbox
    ring = [tuple(p) for p in pts]
    if len(ring) > 1 and ring[0] == ring[-1]:
        ring = ring[:-1]
    edges = (
        (lambda p: p[0] >= W, lambda a, b: _cut_x(a, b, W)),
        (lambda p: p[0] <= E, lambda a, b: _cut_x(a, b, E)),
        (lambda p: p[1] >= S, lambda a, b: _cut_y(a, b, S)),
        (lambda p: p[1] <= N, lambda a, b: _cut_y(a, b, N)),
    )
    for inside, cut in edges:
        out = []
        for i, cur in enumerate(ring):
            prev = ring[i - 1]
            if inside(cur):
                if not inside(prev):
                    out.append(cut(prev, cur))
                out.append(cur)
            elif inside(prev):
                out.append(cut(prev, cur))
        ring = out
        if not ring:
            return []
    ring = [[round(x, 6), round(y, 6)] for x, y in ring]
    return ring + [ring[0]] if len(ring) >= 3 else []


def _cut_x(a, b, x):
    t = (x - a[0]) / (b[0] - a[0])
    return (x, a[1] + (b[1] - a[1]) * t)


def _cut_y(a, b, y):
    t = (y - a[1]) / (b[1] - a[1])
    return (a[0] + (b[0] - a[0]) * t, y)


def water_relation_polygons(relations, ways, nodes, bbox, eps=0.000025, log=print):
    """`natural=water` / `waterway=riverbank` multipolygon relations as water polygons.

    The outer rings are clipped to the scene bbox; inner rings (lock islands, moored-boat
    pontoons mapped as islands) become holes. Relations that cannot be assembled are skipped
    and reported, never closed by guesswork.
    """
    out = []
    for rid, (members, tags) in relations.items():
        if tags.get("type") != "multipolygon":
            continue
        if tags.get("natural") != "water" and tags.get("waterway") != "riverbank":
            continue
        try:
            outers, inners = assemble_multipolygon(members, ways, nodes, eps)
        except RingError as exc:
            log(f"  water relation {rid} skipped: {exc}")
            continue
        for outer in outers:
            ring = clip_ring_to_bbox(outer["pts"], bbox)
            if len(ring) < 4:
                continue
            holes = [h["pts"] for h in inners if point_in_ring(*centroid_ll(h["pts"]), ring)]
            item = {"pts": ring, "closed": True, "osm": f"relation/{rid}"}
            if tags.get("name"):
                item["name"] = tags["name"]
            if holes:
                item["holes"] = holes
            out.append(item)
    return out


# --------------------------------------------------------------------------------------
# Tags
# --------------------------------------------------------------------------------------


def is_underground(tags, passage_counts=True):
    """True for a feature that belongs below the surface layer.

    `tunnel=building_passage` is a route through a building at ground level, not a tunnel, so
    surface roads pass `passage_counts=False` and keep it; platforms pass the default.
    """
    layer = str(tags.get("layer", "") or "").strip()
    if layer:
        try:
            if float(layer) < 0:
                return True
        except ValueError:
            pass
    if tags.get("location") == "underground" or tags.get("underground") == "yes":
        return True
    if tags.get("level"):
        try:
            if float(str(tags["level"]).split(";")[0]) < 0:
                return True
        except ValueError:
            pass
    tunnel = tags.get("tunnel")
    if tunnel == "yes":
        return True
    if tunnel == "building_passage" and passage_counts:
        return True
    return False


def tag_level(tags, default=None):
    raw = str(tags.get("layer", "") or tags.get("level", "") or "").strip()
    if not raw:
        return default
    try:
        return float(raw.split(";")[0])
    except ValueError:
        return default


def extract_hl(tags):
    out = {}
    raw_h = str(tags.get("height", "")).replace("m", "").strip()
    if raw_h:
        try:
            hv = round(float(raw_h.split()[0]), 1)
            if 2 <= hv <= 450:
                out["height"] = hv
        except ValueError:
            pass
    raw_lvl = str(tags.get("building:levels", "")).strip()
    if not raw_lvl:
        raw_lvl = str(tags.get("building:levels:aboveground", "")).strip()
    if raw_lvl:
        try:
            lv = round(float(raw_lvl.split(";")[0]), 1)
            if 1 <= lv <= 120:
                out["levels"] = lv
        except ValueError:
            pass
    return out


def display_name(tags):
    return tags.get("name:en") or tags.get("name") or ""


def span_of(pts):
    lons = [p[0] for p in pts]
    lats = [p[1] for p in pts]
    return max(max(lons) - min(lons), max(lats) - min(lats))


def centroid_ll(pts):
    n = len(pts)
    return (sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n)


def point_in_ring(lon, lat, pts):
    inside = False
    j = len(pts) - 1
    for i in range(len(pts)):
        xi, yi = pts[i][0], pts[i][1]
        xj, yj = pts[j][0], pts[j][1]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def distance_deg(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


# --------------------------------------------------------------------------------------
# Buildings from relations and building:part volumes
# --------------------------------------------------------------------------------------


def relation_building_entries(
    relations,
    ways,
    nodes,
    *,
    min_span=0.00016,
    eps=0.000018,
    rejected=None,
    included=None,
):
    """Building massing carried by multipolygon relations (relation tags win)."""
    buildings = []
    for rid, (members, tags) in sorted(relations.items(), key=lambda kv: int(kv[0])):
        if tags.get("type") != "multipolygon":
            continue
        kind = tags.get("building")
        is_part = bool(tags.get("building:part")) and tags.get("building:part") != "no"
        if not kind and not is_part:
            continue
        try:
            outers, inners = assemble_multipolygon(members, ways, nodes, eps)
        except RingError as exc:
            if rejected is not None:
                rejected.append({"id": f"relation/{rid}", "reason": str(exc)})
            continue
        if not outers:
            if rejected is not None:
                rejected.append({"id": f"relation/{rid}", "reason": "no outer ring"})
            continue
        merged = dict(tags)
        for mtype, ref, _role in members:
            if mtype != "way":
                continue
            mtags = ways.get(ref, ([], {}))[1]
            for key, value in mtags.items():
                if key in merged or key in ("building", "building:part", "type"):
                    continue
                merged[key] = value
        hl = extract_hl(merged)
        name = display_name(merged)
        for outer in outers:
            if span_of(outer["pts"]) < min_span:
                continue
            entry = {
                "pts": outer["pts"],
                "closed": True,
                "kind": (merged.get("building:part") if is_part and not kind else kind) or "yes",
            }
            entry.update(hl)
            if name:
                entry["name"] = name
            if merged.get("name:ko"):
                entry["nameKo"] = merged["name:ko"]
            if is_part:
                entry["part"] = True
            if entry["kind"] == "roof":
                # `building=roof` / `building:part=roof` is a roof slab over platforms or
                # courtyards, not a solid block: the renderer draws it as a canopy.
                entry["canopy"] = True
            if is_underground(merged):
                entry["underground"] = True
                entry["layer"] = tag_level(merged, 0)
            if inners:
                entry["holes"] = [inner["pts"] for inner in inners]
            entry["relation"] = rid
            buildings.append(entry)
            if included is not None:
                included.append(
                    {
                        "id": f"relation/{rid}",
                        "name": name,
                        "kind": entry["kind"],
                        "part": bool(is_part),
                        "rings": len(outers),
                        "holes": len(inners),
                    }
                )
    return buildings


def strip_polygon(pts, half_width_m=2.2):
    """A thin closed polygon along a polyline, in lon/lat, for platform-edge lines.

    Tokyo Station maps its 23 surface platforms only as `railway=platform_edge` lines; the
    `railway=platform` polygons in the same box belong to Yurakucho and Kanda. Building the
    island from the edge keeps the platform badge at the station instead of a neighbouring stop.
    """
    if len(pts) < 2:
        return []
    lat0 = sum(p[1] for p in pts) / len(pts)
    m_per_deg_lat = 111320.0
    m_per_deg_lon = max(1.0, 111320.0 * math.cos(math.radians(lat0)))
    dx = half_width_m / m_per_deg_lon
    dy = half_width_m / m_per_deg_lat

    def normals(i):
        a = pts[max(0, i - 1)]
        b = pts[min(len(pts) - 1, i + 1)]
        ex = (b[0] - a[0]) * m_per_deg_lon
        ey = (b[1] - a[1]) * m_per_deg_lat
        length = math.hypot(ex, ey) or 1.0
        # Perpendicular in metres, converted back to degrees.
        return (-ey / length, ex / length)

    left, right = [], []
    for i, p in enumerate(pts):
        nx, ny = normals(i)
        left.append([round(p[0] + nx * dx, 6), round(p[1] + ny * dy, 6)])
        right.append([round(p[0] - nx * dx, 6), round(p[1] - ny * dy, 6)])
    ring = left + list(reversed(right))
    ring.append(ring[0])
    return ring


def platform_edge_polygons(nodes, ways, eps=0.0):
    """Platform islands built from `railway=platform_edge` lines, grouped by `ref`."""
    by_ref = {}
    for _wid, (nds, tags) in ways.items():
        if tags.get("railway") != "platform_edge":
            continue
        if is_underground(tags):
            continue
        ref = str(tags.get("ref") or "").strip()
        if not ref:
            continue
        pts = resolve_pts(nodes, nds, eps)
        if len(pts) < 2:
            continue
        by_ref.setdefault(ref, []).append(pts)
    out = []
    for ref, lines in sorted(by_ref.items(), key=lambda kv: kv[0]):
        lines.sort(key=len, reverse=True)
        ring = strip_polygon(lines[0])
        if len(ring) < 4:
            continue
        out.append(
            {
                "pts": ring,
                "closed": True,
                "kind": "platform",
                "ref": ref,
                "name": "",
                "edge": True,
            }
        )
    return out


def surface_signals(nodes, ways, limit=160):
    """Rail signals and switches that sit on the surface network.

    A signal belongs to the ways that use its node. Grand Central maps its whole throat as
    `layer=-1` + `tunnel=yes`, so every one of its switches is below ground; drawn as surface
    LEDs they read as an underground yard glowing through the blocks. Only nodes whose ways
    are all at ground level (or that no way uses, which is the common standalone signal) are
    kept for the surface map.
    """
    used = {}
    for _wid, (nds, tags) in ways.items():
        if not tags:
            continue
        underground = is_underground(tags, passage_counts=False)
        for n in nds:
            used.setdefault(n, []).append(underground)
    out = []
    for nid, (lon, lat, tags) in sorted(nodes.items(), key=lambda kv: int(kv[0])):
        if not tags or tags.get("railway") not in ("signal", "switch"):
            continue
        flags = used.get(nid, [])
        if flags and all(flags):
            continue
        out.append({"pt": [lon, lat], "kind": tags["railway"]})
        if len(out) >= limit:
            break
    return out


def way_building_parts(ways, nodes, eps=0.000018, min_span=0.00016):
    """`building:part` ways as separate massing volumes (`part: True`)."""
    parts = []
    for wid, (nds, tags) in ways.items():
        part = building_part_entry(nodes, nds, tags, eps=eps, min_span=min_span)
        if part:
            parts.append(part)
    return parts


def building_part_entry(nodes, nds, tags, eps=0.000018, min_span=0.00016):
    """One `building:part` way as its own massing volume, or None when it is unusable."""
    kind = tags.get("building:part")
    if not kind or kind == "no":
        return None
    pts = resolve_pts(nodes, nds, eps)
    if len(pts) < 4 or pts[0] != pts[-1] or span_of(pts) < min_span:
        return None
    entry = {"pts": pts, "closed": True, "kind": kind, "part": True}
    if kind == "roof":
        entry["canopy"] = True
    entry.update(extract_hl(tags))
    name = display_name(tags)
    if name:
        entry["name"] = name
    return entry


def parent_footprints(buildings):
    """Footprints that a building:part volume sits inside (used to drop the flat shell)."""
    return buildings


def _bbox(pts):
    lons = [p[0] for p in pts]
    lats = [p[1] for p in pts]
    return min(lons), min(lats), max(lons), max(lats)


def covered_by_parts(buildings, parts):
    """Indices of plain shells whose massing is fully described by building:part volumes.

    A flat extrusion under its own parts would double the walls and hide the setback or
    crown, so the shell is dropped when a large share of its footprint is covered by the
    parts and at least one part centroid lies inside it. Part heights are never merged into
    the parent height: every part keeps its own massing volume.
    """
    import itertools

    if not parts:
        return set()
    part_rings = []
    for part in parts:
        ring = part["pts"][:-1] if part["pts"][0] == part["pts"][-1] else part["pts"]
        if len(ring) < 3:
            continue
        part_rings.append((_bbox(ring), ring, centroid_ll(ring)))
    drop = set()
    step = 6
    for idx, bld in enumerate(buildings):
        if bld.get("part") or bld.get("holes"):
            continue
        ring = bld["pts"][:-1] if bld["pts"][0] == bld["pts"][-1] else bld["pts"]
        if len(ring) < 3:
            continue
        bb = _bbox(ring)
        near = [
            (pr, c)
            for (pbb, pr, c) in part_rings
            if not (pbb[2] < bb[0] or pbb[0] > bb[2] or pbb[3] < bb[1] or pbb[1] > bb[3])
        ]
        if not near:
            continue
        containing = [pr for pr, c in near if point_in_ring(c[0], c[1], ring)]
        if not containing:
            continue
        total = hit = 0
        for i, j in itertools.product(range(step), repeat=2):
            lon = bb[0] + (bb[2] - bb[0]) * (i + 0.5) / step
            lat = bb[1] + (bb[3] - bb[1]) * (j + 0.5) / step
            if not point_in_ring(lon, lat, ring):
                continue
            total += 1
            if any(point_in_ring(lon, lat, pr) for pr in containing):
                hit += 1
        if total and hit / total >= 0.85:
            drop.add(idx)
    return drop


def sort_by_proximity(entries, center):
    """Nearest-to-scene-centre first. No cap: the caller keeps every building."""
    return sorted(entries, key=lambda e: distance_deg(centroid_ll(e["pts"]), center))


def write_provenance(path, scene_id, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = dict(payload)
    payload["scene"] = scene_id
    payload["generatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    path.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False, indent=None), encoding="utf-8")
    return path
