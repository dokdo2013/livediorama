"""Small architectural helpers shared by the rail-landmark models (Zurich HB, Landesmuseum,
Tokyo Marunouchi). Every footprint comes from the scene bundle (tools/models/osm_footprint.py);
these helpers only add walls, bands, window bays and roofs on top of it.
"""
import math

import bmesh
from mathutils import Vector


def signed_area(pts):
    a = 0.0
    for i, p in enumerate(pts):
        q = pts[(i + 1) % len(pts)]
        a += p[0] * q[1] - q[0] * p[1]
    return a / 2


def ccw(pts):
    pts = list(pts)
    if signed_area(pts) < 0:
        pts.reverse()
    return pts


def offset(pts, d, min_cos=0.45):
    """Inward miter offset of a counter-clockwise ring by d metres (negative d = outward)."""
    out = []
    n = len(pts)
    for i in range(n):
        cur, prev, nxt = pts[i], pts[(i - 1) % n], pts[(i + 1) % n]
        e1 = (cur[0] - prev[0], cur[1] - prev[1])
        e2 = (nxt[0] - cur[0], nxt[1] - cur[1])
        l1 = math.hypot(*e1) or 1.0
        l2 = math.hypot(*e2) or 1.0
        n1 = (-e1[1] / l1, e1[0] / l1)
        n2 = (-e2[1] / l2, e2[0] / l2)
        bx, by = n1[0] + n2[0], n1[1] + n2[1]
        bl = math.hypot(bx, by)
        if bl < 1e-6:
            bx, by, bl = n1[0], n1[1], 1.0
        bx, by = bx / bl, by / bl
        k = d / max(min_cos, bx * n1[0] + by * n1[1])
        out.append((cur[0] + bx * k, cur[1] + by * k))
    return out


def ring(pts, z):
    return [(x, y, z) for x, y in pts]


def walls(m, slot, pts, z0, z1, inset=0.0):
    p = offset(pts, inset) if inset else pts
    m.loft(slot, [ring(p, z0), ring(p, z1)], cap_start=False, cap_end=False, smooth=False)


def flat_cap(m, slot, outer, z, holes=()):
    """Flat roof at height z over a ring, with optional courtyard holes (bmesh triangle fill)."""
    bm = bmesh.new()
    edges = []
    for r in [outer, *holes]:
        vs = [bm.verts.new((x, y, z)) for x, y in r]
        for i in range(len(vs)):
            edges.append(bm.edges.new((vs[i], vs[(i + 1) % len(vs)])))
    bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=edges, normal=Vector((0, 0, 1)))
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    return m.add_bm(bm, slot, smooth=False)


def slab(m, slot, a, b, normal, depth, z0, z1, cap=False):
    """Thin upright slab on wall edge a->b pushed `depth` out along normal (windows, pilasters)."""
    q = [
        (a[0] + normal[0] * depth, a[1] + normal[1] * depth),
        (b[0] + normal[0] * depth, b[1] + normal[1] * depth),
        (b[0], b[1]),
        (a[0], a[1]),
    ]
    m.loft(slot, [ring(q, z0), ring(q, z1)], cap_start=cap, cap_end=cap, smooth=False)


def bays(length, width, spacing, margin=0.8):
    count = max(1, int(length // spacing))
    step = length / count
    out = []
    for i in range(count):
        t0 = i * step + (step - width) / 2
        if t0 < margin or t0 + width > length - margin:
            continue
        out.append((t0, t0 + width))
    return out


def edges(pts, min_len=3.0):
    """(a, b, length, outward normal, point-at(t)) for each edge of a CCW ring."""
    n = len(pts)
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        ex, ey = b[0] - a[0], b[1] - a[1]
        length = math.hypot(ex, ey)
        if length < min_len:
            continue
        nrm = (ey / length, -ex / length)

        def at(t, a=a, ex=ex, ey=ey, length=length):
            return (a[0] + ex * t / length, a[1] + ey * t / length)

        yield a, b, length, nrm, at


def window_rows(m, slot, pts, rows, width, spacing, depth=0.1, min_len=6.0, frame=None):
    """Window openings on every facade edge: rows = [(z0, z1), ...]."""
    for a, b, length, nrm, at in edges(pts, min_len):
        for t0, t1 in bays(length, width, spacing):
            for z0, z1 in rows:
                if frame:
                    slab(m, frame, at(t0 - 0.2), at(t1 + 0.2), nrm, depth * 0.6, z0 - 0.25, z1 + 0.25)
                slab(m, slot, at(t0), at(t1), nrm, depth, z0, z1)


def band(m, slot, pts, z0, z1, out=0.15):
    p = offset(pts, -out)
    m.loft(slot, [ring(p, z0), ring(p, z1)], cap_start=False, cap_end=False, smooth=False)


def hipped(m, slot, pts, z0, inset, z1, holes=(), top=True):
    """Pitched roof from the eave ring up to a ring inset by `inset` metres, flat top over it."""
    inner = offset(pts, inset)
    m.loft(slot, [ring(offset(pts, -0.3), z0), ring(inner, z1)], cap_start=False, cap_end=False, smooth=False)
    hole_tops = []
    for h in holes:
        hc = ccw(h)
        ho = offset(hc, -inset)  # courtyard ring pushed outward into the wing
        m.loft(slot, [ring(offset(hc, 0.3), z0), ring(ho, z1)], cap_start=False, cap_end=False, smooth=False)
        hole_tops.append(ho)
    if top:
        flat_cap(m, slot, inner, z1, hole_tops)


def disc(cx, cy, r, z, seg=16, phase=0.0):
    return [(cx + r * math.cos(phase + i * math.tau / seg), cy + r * math.sin(phase + i * math.tau / seg), z)
            for i in range(seg)]


def dome(m, slot, cx, cy, r, z0, z1, seg=16, rows=6, phase=0.0, power=1.0):
    secs = []
    for k in range(rows + 1):
        t = k / rows * (math.pi / 2)
        rr = max(r * math.cos(t) ** power, 0.02)
        secs.append(disc(cx, cy, rr, z0 + (z1 - z0) * math.sin(t), seg, phase))
    m.loft(slot, secs, cap_start=False, cap_end=False, smooth=seg > 8)


def pyramid(m, slot, x0, x1, y0, y1, z0, z1, eave=0.4):
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    base = [(x0 - eave, y0 - eave), (x1 + eave, y0 - eave), (x1 + eave, y1 + eave), (x0 - eave, y1 + eave)]
    tip = [(cx, cy)] * 4
    m.loft(slot, [ring(base, z0), [(cx + (p[0] - cx) * 0.02, cy + (p[1] - cy) * 0.02, z1) for p in base]],
           cap_start=True, cap_end=True, smooth=False)
    del tip


def tower(m, wall, roof, cx, cy, half, z0, z1, z_tip, trim=None):
    m.box(wall, cx - half, cx + half, cy - half, cy + half, z0, z1)
    if trim:
        m.box(trim, cx - half - 0.3, cx + half + 0.3, cy - half - 0.3, cy + half + 0.3, z1 - 0.6, z1)
    pyramid(m, roof, cx - half, cx + half, cy - half, cy + half, z1, z_tip)


def grid_surface(m, slot, grid, smooth=True):
    """Open quad surface from a 2D list of (x, y, z) points (rows x cols)."""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in row] for row in grid]
    for r in range(len(vs) - 1):
        for c in range(len(vs[r]) - 1):
            try:
                bm.faces.new((vs[r][c], vs[r][c + 1], vs[r + 1][c + 1], vs[r + 1][c]))
            except ValueError:
                pass
    for f in bm.faces:
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
    return m.add_bm(bm, slot, smooth=smooth)


def centroid(pts):
    return (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))


def roof_to_apex(m, slot, pts, z0, z1, shape="pyramidal", rows=6):
    """Roof over a footprint ring rising to its centroid: pyramidal (straight) or dome (curved)."""
    cx, cy = centroid(pts)
    secs = []
    for k in range(rows + 1):
        t = k / rows
        if shape == "dome":
            a = t * math.pi / 2
            s, z = math.cos(a), z0 + (z1 - z0) * math.sin(a)
        else:
            s, z = 1 - t, z0 + (z1 - z0) * t
        s = max(s, 0.02)
        secs.append([(cx + (x - cx) * s, cy + (y - cy) * s, z) for x, y in pts])
    m.loft(slot, secs, cap_start=False, cap_end=True, smooth=False)
