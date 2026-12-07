"""Set landReachM on maritime scenes whose OSM fetch-box edge crosses the default view.

The fetch closes its land rings along its own clip box, which can sit just inside the scene view;
the tilted ground then draws that closure as a ruler-straight coastline with open water beyond it.
`landReachM` pushes every ring vertex that lies on the ring's own bounding edge outward, which
moves only that closure run — real coastline vertices are untouched.

The reach values below were measured with the fitted default camera (1600x1000) by
scripts/find_coast_reach.py: the smallest reach at which no closure run falls inside the frame.

usage: python3 scripts/set_scene_land_reach.py <scene-id> <s|n|e|w> <metres> [<dir> <metres> ...]
       python3 scripts/set_scene_land_reach.py <scene-id> --clear
"""

import json
import os
import re
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), ".."))
REGISTRY = os.path.join(ROOT, "src", "scenes", "registry.ts")
DIRS = ("n", "s", "e", "w")


def main():
    scene = sys.argv[1]
    args = sys.argv[2:]
    text = open(REGISTRY).read()

    # Locate the scene block by its id, then its mapUrl line (every scene has one).
    marker = f'id: "{scene}"'
    idx = text.index(marker)
    map_idx = text.index("mapUrl:", idx)
    line_end = text.index("\n", map_idx)

    existing = re.search(r"\n(  // [^\n]*\n)*  landReachM: \{ (?:[nsew]: \d+,? ?)+ \},", text[map_idx:line_end + 400])
    block_start = None
    if existing:
        block_start = map_idx + existing.start()
        block_end = map_idx + existing.end()

    reach = {}
    if args and args[0] != "--clear":
        if len(args) % 2:
            raise SystemExit("directions and metres must come in pairs")
        for i in range(0, len(args), 2):
            d = args[i]
            if d not in DIRS:
                raise SystemExit(f"unknown direction {d}")
            reach[d] = int(args[i + 1])

    if not reach:
        if block_start is not None:
            text = text[:block_start] + text[block_end:]
        else:
            print(f"{scene}: nothing to clear")
            return
    else:
        fields = ", ".join(f"{d}: {reach[d]}" for d in DIRS if d in reach)
        line = f"  landReachM: {{ {fields} }},"
        if block_start is not None:
            text = text[:block_start] + "\n" + line + text[block_end:]
        else:
            comment = (
                "  // The OSM fetch closes its land ring along its own clip box; that edge crossed the\n"
                "  // default view as a ruler-straight fake coastline, so it is pushed off-screen.\n"
            )
            text = text[:line_end + 1] + comment + line + "\n" + text[line_end + 1:]

    open(REGISTRY, "w").write(text)
    print(f"{scene}: landReachM {reach or 'cleared'}")


if __name__ == "__main__":
    main()
