"""Shared helpers for LiveDiorama model scripts (run inside Blender: blender -b -P build_all.py).

Conventions: +X forward (nose/bow), +Y left (port), +Z up, meters, origin on the ground /
waterline under the model centre. Every face belongs to a named material slot; the runtime
recolours slots (body, accent, ...) per livery. Export format (.ldm, little endian):
  magic 'LDM1' | u32 jsonLen | json header | padding to 4 | vertices
  vertex = i16 x,y,z (quantised to bounds) | i8 nx,ny,nz | u8 slot   (10 bytes, non-indexed tris)
"""
import bpy, bmesh, json, math, struct, os
from mathutils import Vector, Matrix

OUT_DIR = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "..", "public", "models"))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


class Model:
    def __init__(self, name, slots):
        """slots: list of (slot_name, '#rrggbb', kind) kind in solid|glass|light|dark|clear (clear = translucent roof glazing)"""
        self.name = name
        self.slots = slots
        self.slot_index = {s[0]: i for i, s in enumerate(slots)}
        self.parts = []  # (bmesh, slot, smooth)

    # ---- primitives -----------------------------------------------------
    def add_bm(self, bm, slot, smooth=False):
        self.parts.append((bm, self.slot_index[slot], smooth))
        return bm

    def box(self, slot, x0, x1, y0, y1, z0, z1, bevel=0.0, seg=2):
        if x0 > x1: x0, x1 = x1, x0
        if y0 > y1: y0, y1 = y1, y0
        if z0 > z1: z0, z1 = z1, z0
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co = Vector(((x0 + x1) / 2 + v.co.x * (x1 - x0), (y0 + y1) / 2 + v.co.y * (y1 - y0), (z0 + z1) / 2 + v.co.z * (z1 - z0)))
        if bevel > 0:
            bevel = min(bevel, 0.45 * min(x1 - x0, y1 - y0, z1 - z0))
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=seg, affect='EDGES', profile=0.5)
        return self.add_bm(bm, slot, smooth=False)

    def cyl(self, slot, p0, p1, r0, r1=None, seg=16, caps=True, smooth=True):
        """Cylinder / cone between two points."""
        if r1 is None:
            r1 = r0
        p0, p1 = Vector(p0), Vector(p1)
        axis = p1 - p0
        length = axis.length
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=seg, radius1=r0, radius2=r1, depth=length)
        rot = Vector((0, 0, 1)).rotation_difference(axis.normalized()).to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=Matrix.Translation((p0 + p1) / 2) @ rot, verts=bm.verts)
        return self.add_bm(bm, slot, smooth=smooth)

    def loft(self, slot, sections, cap_start=True, cap_end=True, smooth=True, close=True):
        """Skin a list of cross-sections. Each section is a list of (x, y, z) with equal point count."""
        bm = bmesh.new()
        rings = [[bm.verts.new(p) for p in sec] for sec in sections]
        n = len(rings[0])
        last = n if close else n - 1
        for a, b in zip(rings, rings[1:]):
            for i in range(last):
                j = (i + 1) % n
                try:
                    bm.faces.new((a[i], a[j], b[j], b[i]))
                except ValueError:
                    pass
        if cap_start and close:
            try: bm.faces.new(list(reversed(rings[0])))
            except ValueError: pass
        if cap_end and close:
            try: bm.faces.new(rings[-1])
            except ValueError: pass
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return self.add_bm(bm, slot, smooth=smooth)

    def mark(self):
        return len(self.parts)

    def mirror_y(self, start):
        """Mirror every part added since `start` across the XZ plane (left/right symmetry)."""
        for bm, slot, smooth in list(self.parts[start:]):
            m = bm.copy()
            bmesh.ops.scale(m, vec=(1, -1, 1), verts=m.verts)
            bmesh.ops.reverse_faces(m, faces=m.faces)
            self.parts.append((m, slot, smooth))

    # ---- export ---------------------------------------------------------
    def export(self, meta=None):
        verts = []  # (co, normal, slot)
        for bm, slot, smooth in self.parts:
            bmesh.ops.triangulate(bm, faces=bm.faces)
            bm.normal_update()
            for f in bm.faces:
                if f.calc_area() < 1e-9:
                    continue
                for loop in f.loops:
                    n = loop.vert.normal if smooth else f.normal
                    verts.append((loop.vert.co.copy(), n.copy(), slot))
            bm.free()
        lo = Vector((min(v[0].x for v in verts), min(v[0].y for v in verts), min(v[0].z for v in verts)))
        hi = Vector((max(v[0].x for v in verts), max(v[0].y for v in verts), max(v[0].z for v in verts)))
        size = Vector((max(hi.x - lo.x, 1e-6), max(hi.y - lo.y, 1e-6), max(hi.z - lo.z, 1e-6)))
        header = {
            "name": self.name,
            "vertexCount": len(verts),
            "min": [round(c, 4) for c in lo],
            "max": [round(c, 4) for c in hi],
            "slots": [{"name": s[0], "color": s[1], "kind": s[2]} for s in self.slots],
        }
        if meta:
            header.update(meta)
        hj = json.dumps(header, separators=(",", ":")).encode()
        pad = (-(8 + len(hj))) % 4
        buf = bytearray(b"LDM1" + struct.pack("<I", len(hj) + pad) + hj + b" " * pad)
        q = lambda v, a, b: max(-32767, min(32767, round(((v - a) / b) * 65534 - 32767)))
        for co, n, slot in verts:
            buf += struct.pack("<hhhbbbB", q(co.x, lo.x, size.x), q(co.y, lo.y, size.y), q(co.z, lo.z, size.z),
                               round(n.x * 127), round(n.y * 127), round(n.z * 127), slot)
        os.makedirs(OUT_DIR, exist_ok=True)
        path = os.path.join(OUT_DIR, self.name + ".ldm")
        with open(path, "wb") as fh:
            fh.write(buf)
        print(f"LDM {self.name}: {len(verts)//3} tris, {len(buf)/1024:.1f} KB, size {size.x:.2f} x {size.y:.2f} x {size.z:.2f} m")
        return path


class Shell:
    """A lofted body (train car, fuselage) described by stations (x, half_width, z_bottom, z_top).

    `band` lays a slightly proud strip of another material around the body between two heights
    (window bands, stripes, roofs, bellies) so paint follows the real curvature."""

    def __init__(self, stations, power=2.0, n=20):
        self.st = sorted(stations)
        self.power = power
        self.n = n

    def loft(self, m, slot):
        secs = [superellipse(0, (zb + zt) / 2, max(ry, 1e-3), max((zt - zb) / 2, 1e-3), self.n, self.power, x)
                for x, ry, zb, zt in self.st]
        return m.loft(slot, secs)

    def at(self, x):
        """Interpolated (half_width, z_bottom, z_top) at x."""
        st = self.st
        if x <= st[0][0]:
            return st[0][1:]
        for a, b in zip(st, st[1:]):
            if x <= b[0]:
                t = (x - a[0]) / max(b[0] - a[0], 1e-9)
                return tuple(a[i] + (b[i] - a[i]) * t for i in (1, 2, 3))
        return st[-1][1:]

    def band(self, m, slot, f0, f1, x0=-1e9, x1=1e9, k=1.008, samples=4):
        p = self.power
        xs = sorted(set([s[0] for s in self.st if x0 - 1e-6 <= s[0] <= x1 + 1e-6]
                        + [x for x in (x0, x1) if self.st[0][0] < x < self.st[-1][0]]))
        secs = []
        for x in xs:
            ry, zb, zt = self.at(x)
            cz = (zb + zt) / 2
            rz = max((zt - zb) / 2, 1e-3)
            a = zb + (zt - zb) * f0
            b = zb + (zt - zb) * f1
            left = []
            for i in range(samples + 1):
                z = a + (b - a) * i / samples
                t = min(1.0, abs((z - cz) / rz))
                hw = max(ry, 1e-3) * (max(0.0, 1 - t ** p)) ** (1 / p) * k
                left.append((cz + (z - cz) * k, hw))
            secs.append([(x, -hw, z) for z, hw in left] + [(x, hw, z) for z, hw in reversed(left)])
        if len(secs) >= 2:
            m.loft(slot, secs)


def superellipse(cy, cz, ry, rz, n=20, power=2.6, x=0.0, z_flat=None):
    """Rounded cross-section in the YZ plane at station x (fuselages, hull sections)."""
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        y = cy + ry * (abs(c) ** (2 / power)) * (1 if c >= 0 else -1)
        z = cz + rz * (abs(s) ** (2 / power)) * (1 if s >= 0 else -1)
        if z_flat is not None and z < z_flat:
            z = z_flat
        pts.append((x, y, z))
    return pts
