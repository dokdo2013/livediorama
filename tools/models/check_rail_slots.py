"""Report the z-extent of each material slot of the built rail models, so the new two-tone
`belt` band can be checked at the geometry level rather than by pixel sampling."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ldm

RECORDS = []
_orig_export = ldm.Model.export


def export(self, meta=None):
    names = [s[0] for s in self.slots]
    extents = {}
    for bm, slot, _smooth in self.parts:
        zs = [v.co.z for v in bm.verts]
        if not zs:
            continue
        lo, hi = min(zs), max(zs)
        cur = extents.get(names[slot])
        extents[names[slot]] = (lo, hi) if cur is None else (min(cur[0], lo), max(cur[1], hi))
    RECORDS.append((self.name, extents))
    return _orig_export(self, meta)


ldm.Model.export = export

import rail

rail.build()

print("=== slot z extents (m) ===")
for name, extents in RECORDS:
    if not name.startswith("train-"):
        continue
    print(f"-- {name}")
    for slot in ("body", "belt", "stripe", "roof", "glass", "nose", "under"):
        if slot in extents:
            lo, hi = extents[slot]
            print(f"     {slot:8s} {lo:6.2f} .. {hi:6.2f}")
