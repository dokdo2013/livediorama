#!/usr/bin/env python3
"""Ports of LA & Long Beach: put the Vincent Thomas Bridge carriageways into the scene's bridge layer.

The deck ways (OSM 159324574, 159324588, 1150358357, 970089542) are tagged highway=construction
(construction=motorway) during the deck works, so the scene fetch, which keeps drivable highway
classes only, dropped them and the bridge showed as a label over open water.

    python3 scripts/build_la_bridges.py /tmp/vtb.osm     # OSM API /map dump around the bridge

Evidence: docs/fidelity/port-of-los-angeles.md.
"""
import json, sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAP = ROOT / 'public/scenes/port-of-los-angeles/data/map-osm.json'


def main():
    root = ET.parse(sys.argv[1]).getroot()
    nodes = {n.get('id'): (float(n.get('lon')), float(n.get('lat'))) for n in root.iter('node')}
    decks = []
    for w in root.iter('way'):
        t = {x.get('k'): x.get('v') for x in w.findall('tag')}
        if t.get('bridge:name') != 'Vincent Thomas Bridge' or t.get('bridge') != 'yes':
            continue
        if t.get('highway') not in ('motorway', 'construction'):
            continue
        refs = [nd.get('ref') for nd in w.findall('nd')]
        if any(r not in nodes for r in refs):
            raise SystemExit(f'way {w.get("id")} has nodes outside the dump')
        decks.append((int(w.get('id')), [[round(nodes[r][0], 5), round(nodes[r][1], 5)] for r in refs]))
    decks.sort()
    data = json.loads(MAP.read_text())
    bridges = data['layers']['bridges']
    have = {json.dumps(b['pts']) for b in bridges}
    added = 0
    for wid, pts in decks:
        if json.dumps(pts) in have:
            continue
        bridges.append({'pts': pts, 'kind': 'motorway'})
        added += 1
    # Name the new bridge (it had no label): middle of its main span (src/scenes/la-bridges.ts).
    lms = [l for l in data['landmarks'] if l['id'] != 'lb-gateway']
    lms.append({'id': 'lb-gateway', 'lat': 33.76483, 'lon': -118.22125, 'en': 'Long Beach International Gateway',
                'ko': '롱비치 인터내셔널 게이트웨이', 'kind': 'bridge'})
    data['landmarks'] = lms
    MAP.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False))
    print('deck ways', [w for w, _ in decks], 'added', added, file=sys.stderr)


if __name__ == '__main__':
    main()
