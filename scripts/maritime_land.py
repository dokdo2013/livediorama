"""Land / water / underground helpers for the maritime OSM compilers.

Pure functions (no network) so they can be unit tested with synthetic data.

Coordinates are [lon, lat] lists. A clip rectangle is (west, south, east, north).

OSM conventions used here:
- natural=coastline ways are drawn with land on the LEFT and water on the right
  (https://wiki.openstreetmap.org/wiki/Tag:natural%3Dcoastline). A closed ring
  that runs counter-clockwise is therefore an island, a clockwise ring is water.
- Water areas are natural=water / waterway=riverbank|dock ways, or multipolygon
  relations whose inner rings are islands (land) inside the water.
- tunnel=* (anything but "no" / "building_passage") and location=underground
  mark ways that run below the surface and are never drawn.
- layer<0 without a tunnel tag is ambiguous in OSM: it is used for immersed
  tunnel approaches but also for roads that merely pass under an overpass or run
  in an open cutting. Such "sunken" ways are dropped only where they would be
  painted over water (see touches_water); on land they stay visible.
"""
from __future__ import annotations

import math
import sys

sys.setrecursionlimit(max(sys.getrecursionlimit(), 20000))

Pt = list  # [lon, lat]
Rect = tuple  # (w, s, e, n)


# ---------------------------------------------------------------------------
# Underground filter
# ---------------------------------------------------------------------------

def is_underground(tags: dict) -> bool:
    """True when an OSM way runs below ground and must not be drawn on the surface."""
    tunnel = (tags.get("tunnel") or "").strip().lower()
    # building_passage runs at street level through a building, not below ground.
    if tunnel and tunnel not in ("no", "building_passage"):
        return True
    if (tags.get("location") or "").strip().lower() in ("underground", "underwater"):
        return True
    return False


def is_sunken(tags: dict) -> bool:
    """layer<0 without tunnel/cutting: below something, maybe below the water."""
    if is_underground(tags) or (tags.get("cutting") or "no") != "no":
        return False
    raw_layer = (tags.get("layer") or "").strip()
    if not raw_layer:
        return False
    try:
        return float(raw_layer.split(";")[0]) < 0
    except ValueError:
        return False


def touches_water(pts, land_polys, water_polys) -> bool:
    """True if any vertex or segment midpoint of a polyline sits on water."""
    samples = list(pts) + [[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] for a, b in zip(pts, pts[1:])]
    return any(classify(p[0], p[1], land_polys, water_polys) == "water" for p in samples)


# ---------------------------------------------------------------------------
# Small geometry helpers
# ---------------------------------------------------------------------------

def signed_area(ring) -> float:
    """Shoelace area in lon/lat units; positive = counter-clockwise (x east, y north)."""
    n = len(ring)
    if n < 3:
        return 0.0
    a = 0.0
    for i in range(n):
        x1, y1 = ring[i]
        x2, y2 = ring[(i + 1) % n]
        a += x1 * y2 - x2 * y1
    return a / 2.0


def point_in_ring(x: float, y: float, ring) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-300) + xi:
            inside = not inside
        j = i
    return inside


def inside_rect(p, rect, eps=0.0) -> bool:
    w, s, e, n = rect
    return w - eps <= p[0] <= e + eps and s - eps <= p[1] <= n + eps


def close_ring(pts):
    if pts and pts[0] != pts[-1]:
        return pts + [pts[0]]
    return pts


def open_ring(pts):
    if len(pts) > 1 and pts[0] == pts[-1]:
        return pts[:-1]
    return pts


# ---------------------------------------------------------------------------
# Way stitching (by node id, so rounding never breaks a join)
# ---------------------------------------------------------------------------

def stitch(seqs, allow_reverse: bool):
    """Join node-id sequences end to end. Coastlines keep their direction
    (allow_reverse=False); multipolygon members may be reversed."""
    pending = [list(s) for s in seqs if len(s) >= 2]
    chains = []
    while pending:
        chain = pending.pop()
        progressed = True
        while progressed and not (len(chain) >= 4 and chain[0] == chain[-1]):
            progressed = False
            for k, s in enumerate(pending):
                if chain[-1] == s[0]:
                    chain = chain + s[1:]
                elif chain[0] == s[-1]:
                    chain = s[:-1] + chain
                elif allow_reverse and chain[-1] == s[-1]:
                    chain = chain + list(reversed(s))[1:]
                elif allow_reverse and chain[0] == s[0]:
                    chain = list(reversed(s))[:-1] + chain
                else:
                    continue
                pending.pop(k)
                progressed = True
                break
        chains.append(chain)
    return chains


# ---------------------------------------------------------------------------
# Rectangle clipping
# ---------------------------------------------------------------------------

def _clip_segment(a, b, rect):
    """Liang-Barsky. Returns (t0, t1) of the visible part or None."""
    w, s, e, n = rect
    dx, dy = b[0] - a[0], b[1] - a[1]
    t0, t1 = 0.0, 1.0
    for p, q in ((-dx, a[0] - w), (dx, e - a[0]), (-dy, a[1] - s), (dy, n - a[1])):
        if p == 0:
            if q < 0:
                return None
            continue
        r = q / p
        if p < 0:
            if r > t1:
                return None
            if r > t0:
                t0 = r
        else:
            if r < t0:
                return None
            if r < t1:
                t1 = r
    return t0, t1


def _lerp(a, b, t):
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]


def clip_polyline(pts, rect):
    """Split a polyline into the runs that lie inside rect."""
    runs, cur = [], None
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        seg = _clip_segment(a, b, rect)
        if seg is None:
            if cur:
                runs.append(cur)
                cur = None
            continue
        t0, t1 = seg
        p0 = list(a) if t0 <= 0 else _lerp(a, b, t0)
        p1 = list(b) if t1 >= 1 else _lerp(a, b, t1)
        if cur is None or t0 > 0:
            if cur:
                runs.append(cur)
            cur = [p0]
        if p1 != cur[-1]:
            cur.append(p1)
        if t1 < 1:
            runs.append(cur)
            cur = None
    if cur:
        runs.append(cur)
    return [r for r in runs if len(r) >= 2]


def clip_ring(ring, rect):
    """Sutherland-Hodgman clip of a closed ring to an axis-aligned rectangle."""
    w, s, e, n = rect
    out = open_ring([list(p) for p in ring])
    for inside, cross in (
        (lambda p: p[0] >= w, lambda a, b: _lerp(a, b, (w - a[0]) / (b[0] - a[0]))),
        (lambda p: p[0] <= e, lambda a, b: _lerp(a, b, (e - a[0]) / (b[0] - a[0]))),
        (lambda p: p[1] >= s, lambda a, b: _lerp(a, b, (s - a[1]) / (b[1] - a[1]))),
        (lambda p: p[1] <= n, lambda a, b: _lerp(a, b, (n - a[1]) / (b[1] - a[1]))),
    ):
        if not out:
            break
        src, out = out, []
        prev = src[-1]
        for cur in src:
            if inside(cur):
                if not inside(prev):
                    out.append(cross(prev, cur))
                out.append(cur)
            elif inside(prev):
                out.append(cross(prev, cur))
            prev = cur
    if len(out) < 3:
        return []
    return close_ring(out)


# ---------------------------------------------------------------------------
# Coastline -> land polygons
# ---------------------------------------------------------------------------

def _perimeter_t(p, rect):
    """Counter-clockwise position along the rectangle boundary, starting at SW."""
    w, s, e, n = rect
    W, H = e - w, n - s
    x, y = p
    d = {
        "s": abs(y - s),
        "e": abs(x - e),
        "n": abs(y - n),
        "w": abs(x - w),
    }
    side = min(d, key=d.get)
    if side == "s":
        return min(max(x - w, 0.0), W)
    if side == "e":
        return W + min(max(y - s, 0.0), H)
    if side == "n":
        return W + H + min(max(e - x, 0.0), W)
    return 2 * W + H + min(max(n - y, 0.0), H)


def _snap_to_boundary(p, rect):
    w, s, e, n = rect
    x = min(max(p[0], w), e)
    y = min(max(p[1], s), n)
    d = {"s": abs(y - s), "e": abs(x - e), "n": abs(y - n), "w": abs(x - w)}
    side = min(d, key=d.get)
    if side == "s":
        return [x, s]
    if side == "e":
        return [e, y]
    if side == "n":
        return [x, n]
    return [w, y]


def _corners_between(t_from, t_to, rect):
    """Rectangle corners met when walking CCW from t_from to t_to."""
    w, s, e, n = rect
    W, H = e - w, n - s
    P = 2 * (W + H)
    corners = [(W, [e, s]), (W + H, [e, n]), (2 * W + H, [w, n]), (P, [w, s])]
    span = (t_to - t_from) % P
    out = []
    for rounds in (0, 1):
        for tc, c in corners:
            d = tc + rounds * P - t_from
            if 0 < d < span:
                out.append((d, list(c)))
    out.sort(key=lambda x: x[0])
    return [c for _, c in out]


def coastline_land(coast_chains, rect, default_land: bool, log=None):
    """Build land and water rings inside rect from directed coastline chains.

    coast_chains: list of [lon, lat] polylines with land on the left.
    default_land: what the rect is when no coastline crosses it.
    Returns (land_rings, water_rings); every ring is closed ([0] == [-1]).
    """
    say = log or (lambda *_: None)
    w, s, e, n = rect
    W, H = e - w, n - s
    P = 2 * (W + H)
    land, water = [], []
    pieces = []
    containing_land = None
    for chain in coast_chains:
        if len(chain) < 2:
            continue
        closed = chain[0] == chain[-1] and len(chain) >= 4
        if closed and all(inside_rect(p, rect) for p in chain):
            ring = [list(p) for p in chain]
            (land if signed_area(open_ring(ring)) > 0 else water).append(ring)
            continue
        work = [list(p) for p in chain]
        if closed:
            # Rotate so the walk starts outside the rect and no run wraps the seam.
            ring = open_ring(work)
            k = next((i for i, p in enumerate(ring) if not inside_rect(p, rect)), 0)
            work = ring[k:] + ring[:k] + [ring[k]]
        runs = clip_polyline(work, rect)
        if not runs and closed:
            cx, cy = (w + e) / 2, (s + n) / 2
            if point_in_ring(cx, cy, open_ring(work)):
                containing_land = signed_area(open_ring(work)) > 0
            continue
        for r in runs:
            gap0 = 0.0 if not inside_rect(r[0], rect, -1e-9) else _dist_to_boundary(r[0], rect)
            gap1 = 0.0 if not inside_rect(r[-1], rect, -1e-9) else _dist_to_boundary(r[-1], rect)
            if gap0 > 1e-7 or gap1 > 1e-7:
                say(f"coastline run ends inside clip box (gap {max(gap0, gap1) * 111000:.0f} m), snapping to edge")
            a = _snap_to_boundary(r[0], rect)
            b = _snap_to_boundary(r[-1], rect)
            pts = ([a] if a != r[0] else []) + r + ([b] if b != r[-1] else [])
            pieces.append(pts)

    if not pieces:
        is_land = default_land if containing_land is None else containing_land
        if is_land:
            land.append([[w, s], [e, s], [e, n], [w, n], [w, s]])
        return land, water

    t_in = [_perimeter_t(p[0], rect) for p in pieces]
    used = [False] * len(pieces)
    for start in range(len(pieces)):
        if used[start]:
            continue
        ring = []
        cur = start
        for _ in range(len(pieces) + 1):
            used[cur] = True
            ring.extend(pieces[cur])
            t_out = _perimeter_t(pieces[cur][-1], rect)
            best, best_d = None, None
            for j in range(len(pieces)):
                if used[j] and j != start:
                    continue
                d = (t_in[j] - t_out) % P
                if best_d is None or d < best_d:
                    best, best_d = j, d
            if best is None:
                break
            ring.extend(_corners_between(t_out, t_in[best], rect))
            if best == start:
                break
            cur = best
        ring = close_ring(ring)
        if len(ring) >= 4 and abs(signed_area(open_ring(ring))) > 1e-12:
            land.append(ring)
    return land, water


def _dist_to_boundary(p, rect):
    w, s, e, n = rect
    return min(abs(p[0] - w), abs(p[0] - e), abs(p[1] - s), abs(p[1] - n))


# ---------------------------------------------------------------------------
# Multipolygon water areas with islands
# ---------------------------------------------------------------------------

def multipolygon_rings(members, way_nodes):
    """members: [(role, way_id)], way_nodes: {way_id: [node ids]}.
    Returns [(outer_ids, [inner_ids, ...])] with closed node-id rings."""
    outer_seqs = [way_nodes[w] for r, w in members if r in ("outer", "") and w in way_nodes]
    inner_seqs = [way_nodes[w] for r, w in members if r == "inner" and w in way_nodes]
    outers = [c for c in stitch(outer_seqs, True) if len(c) >= 4 and c[0] == c[-1]]
    inners = [c for c in stitch(inner_seqs, True) if len(c) >= 4 and c[0] == c[-1]]
    return outers, inners


def assign_holes(outer_rings, inner_rings):
    """Attach each inner ring (coordinates) to the smallest outer ring that contains it."""
    polys = [(o, []) for o in outer_rings]
    areas = [abs(signed_area(open_ring(o))) for o in outer_rings]
    for inner in inner_rings:
        probe = inner[0]
        best = None
        for k, o in enumerate(outer_rings):
            if point_in_ring(probe[0], probe[1], open_ring(o)) and (best is None or areas[k] < areas[best]):
                best = k
        if best is not None:
            polys[best][1].append(inner)
    return polys


def in_water(x, y, water_polys) -> bool:
    """water_polys: [{"pts": ring, "holes": [ring...]}]."""
    for wp in water_polys:
        if point_in_ring(x, y, wp["pts"]) and not any(point_in_ring(x, y, h) for h in wp.get("holes", [])):
            return True
    return False


def classify(x, y, land_polys, water_polys) -> str:
    """Surface at a point exactly as HarborMapLayer paints it: sea background,
    then land polygons, then water cut-outs (holes are land again)."""
    if in_water(x, y, water_polys):
        return "water"
    if any(point_in_ring(x, y, lp["pts"]) for lp in land_polys):
        return "land"
    return "water"
