"""Project an OpenStreetMap building outline from a compiled scene map onto the building's own axes.

Plain Python (no Blender). Used to write the FOOTPRINT / AXIS / anchor constants of a baked landmark:

    python3 tools/models/footprint.py new-york-gct "Grand Central Terminal"
    python3 tools/models/footprint.py london-st-pancras "St Pancras International Station" --axis-deg 2

Conventions match tools/models/seoul284.py and the renderer (src/renderer/diorama/urban-landmarks.ts):
  origin = mean of the outline's unique vertices (lon, lat), metres on a local tangent plane
  +X = long axis (or the bearing given with --axis-deg, degrees clockwise from north)
  +Y = left of +X seen from above
  AXIS_EAST, AXIS_SOUTH = +X expressed in the scene's ground axes (x east, y south)
The script also lists the `building:part` volumes whose centre lies inside the outline: the renderer
hides those together with the shell when the baked mesh replaces it.
"""
import json
import math
import os
import sys

R = 6378137.0
D = math.pi / 180


def load(scene):
    root = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", ".."))
    with open(os.path.join(root, "public", "scenes", scene, "data", "map-osm.json")) as f:
        return json.load(f)


def unique(pts):
    out = []
    for p in pts:
        if not out or abs(p[0] - out[-1][0]) > 1e-9 or abs(p[1] - out[-1][1]) > 1e-9:
            out.append(p)
    if len(out) > 1 and abs(out[0][0] - out[-1][0]) < 1e-9 and abs(out[0][1] - out[-1][1]) < 1e-9:
        out.pop()
    return out


def to_local(pts, lon0, lat0):
    k = math.cos(lat0 * D) * R * D
    return [((lon - lon0) * k, (lat - lat0) * R * D) for lon, lat in pts]


def inside(x, y, ring):
    c = False
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i]
        x2, y2 = ring[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def area(ring):
    a = 0.0
    for i, p in enumerate(ring):
        q = ring[(i + 1) % len(ring)]
        a += p[0] * q[1] - q[0] * p[1]
    return a / 2


def principal_bearing(en):
    """Bearing (deg clockwise from north) of the longest outline edge direction, weighted by length."""
    best = {}
    for i, p in enumerate(en):
        q = en[(i + 1) % len(en)]
        dx, dy = q[0] - p[0], q[1] - p[1]
        L = math.hypot(dx, dy)
        if L < 1:
            continue
        b = (math.degrees(math.atan2(dx, dy)) + 180) % 180
        key = round(b)
        best[key] = best.get(key, 0) + L
    return max(best.items(), key=lambda kv: kv[1])[0]


def main():
    scene, name = sys.argv[1], sys.argv[2]
    axis_deg = None
    index = None
    if "--axis-deg" in sys.argv:
        axis_deg = float(sys.argv[sys.argv.index("--axis-deg") + 1])
    if "--index" in sys.argv:
        index = int(sys.argv[sys.argv.index("--index") + 1])
    data = load(scene)
    blds = data["layers"]["buildings"]
    hits = [(i, b) for i, b in enumerate(blds) if (b.get("name") or "") == name and (index is None or i == index)]
    if not hits:
        sys.exit(f"no building named {name!r}")
    i, b = hits[0]
    ring = unique(b["pts"])
    lon0 = sum(p[0] for p in ring) / len(ring)
    lat0 = sum(p[1] for p in ring) / len(ring)
    en = to_local(ring, lon0, lat0)
    if area(en) < 0:
        en.reverse()
    bearing = axis_deg if axis_deg is not None else principal_bearing(en)
    ue, un = math.sin(bearing * D), math.cos(bearing * D)
    loc = [(e * ue + n * un, -e * un + n * ue) for e, n in en]
    xs = [p[0] for p in loc]
    ys = [p[1] for p in loc]
    print(f"# building index {i} name={name!r} kind={b.get('kind')} height={b.get('height')} "
          f"levels={b.get('levels')} part={b.get('part')} shellOfParts={b.get('shellOfParts')}")
    print(f"ANCHOR = ({lon0:.7f}, {lat0:.7f})")
    print(f"BEARING_DEG = {bearing}")
    print(f"AXIS_EAST = {ue!r}")
    print(f"AXIS_SOUTH = {-un!r}")
    print(f"# extent x {min(xs):.1f}..{max(xs):.1f} ({max(xs)-min(xs):.1f} m), "
          f"y {min(ys):.1f}..{max(ys):.1f} ({max(ys)-min(ys):.1f} m), area {area(loc):.0f} m2")
    print("FOOTPRINT = [")
    for x, y in loc:
        print(f"    ({x:.2f}, {y:.2f}),")
    print("]")
    # building:part volumes inside the outline
    for j, o in enumerate(blds):
        if j == i or not o.get("pts"):
            continue
        r = unique(o["pts"])
        cx = sum(p[0] for p in r) / len(r)
        cy = sum(p[1] for p in r) / len(r)
        e, n = to_local([(cx, cy)], lon0, lat0)[0]
        if inside(e, n, en):
            pl = to_local(r, lon0, lat0)
            lx = [(p[0] * ue + p[1] * un, -p[0] * un + p[1] * ue) for p in pl]
            print(f"# inside: index {j} name={o.get('name')!r} part={o.get('part')} kind={o.get('kind')} "
                  f"height={o.get('height')} minHeight={o.get('minHeight')} levels={o.get('levels')} "
                  f"x {min(p[0] for p in lx):.1f}..{max(p[0] for p in lx):.1f} "
                  f"y {min(p[1] for p in lx):.1f}..{max(p[1] for p in lx):.1f}")


if __name__ == "__main__":
    main()
