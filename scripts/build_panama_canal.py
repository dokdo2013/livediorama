#!/usr/bin/env python3
"""Panama Canal (Miraflores) scene: lock chambers, gates and mule tracks from OSM, jungle cover
from OSM natural/landuse, and a hill shade from the AWS Terrain Tiles (SRTM-derived).

    # OSM API /map dumps of the lock sites and the scene (Overpass is often at capacity):
    python3 scripts/build_panama_canal.py --osm /tmp/pla/*.osm [--terrain-cache /tmp/pla/terrain]

Writes
  src/scenes/panama-locks.ts                       chambers, gates, mule tracks (generated)
  public/scenes/panama-canal/data/map-osm.json     landuse += forest / scrub / grass / wetland
  public/scenes/panama-canal/data/terrain-shade.png  hill shade over the scene bbox

Evidence and the published dimensions used are in docs/fidelity/panama-canal.md.
"""
import argparse, io, json, math, os, sys, urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BBOX = dict(minLat=8.962, minLon=-79.622, maxLat=9.028, maxLon=-79.562)

# Published chamber widths (m): original locks 110 ft, Neopanamax (Cocoli) 55 m.
SITES = {
    'miraflores': dict(box=(-79.600, 8.988, -79.583, 9.006), width=33.53, gate='miter', mules=True),
    'pedroMiguel': dict(box=(-79.622, 9.008, -79.603, 9.027), width=33.53, gate='miter', mules=True),
    'cocoli': dict(box=(-79.612, 8.972, -79.585, 8.996), width=55.0, gate='rolling', mules=False),
}
VEG = {('natural', 'wood'): 'forest', ('landuse', 'forest'): 'forest', ('natural', 'scrub'): 'scrub',
       ('natural', 'heath'): 'scrub', ('natural', 'grassland'): 'grass', ('landuse', 'meadow'): 'grass',
       ('natural', 'wetland'): 'wetland'}


def load(paths):
    nodes, ways, rels = {}, {}, {}
    for p in paths:
        root = ET.parse(p).getroot()
        for n in root.iter('node'):
            nodes[n.get('id')] = (float(n.get('lon')), float(n.get('lat')))
        for w in root.iter('way'):
            ways[w.get('id')] = ([nd.get('ref') for nd in w.findall('nd')], {t.get('k'): t.get('v') for t in w.findall('tag')})
        for r in root.iter('relation'):
            rels[r.get('id')] = ([(m.get('type'), m.get('ref'), m.get('role')) for m in r.findall('member')],
                                 {t.get('k'): t.get('v') for t in r.findall('tag')})
    return nodes, ways, rels


def pts_of(nodes, refs):
    g = [nodes[r] for r in refs if r in nodes]
    return g if len(g) == len(refs) else None


LAT0 = 8.995
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110540


def to_m(p):
    return ((p[0] - BBOX['minLon']) * KX, (p[1] - LAT0) * KY)


def to_ll(x, y):
    return (round(x / KX + BBOX['minLon'], 7), round(y / KY + LAT0, 7))


def in_box(p, b):
    return b[0] <= p[0] <= b[2] and b[1] <= p[1] <= b[3]


def locks(nodes, ways):
    gates_all = []
    for wid, (refs, t) in ways.items():
        if t.get('waterway') != 'lock_gate':
            continue
        g = pts_of(nodes, refs)
        if not g:
            continue
        m = [to_m(p) for p in g]
        cx = sum(x for x, _ in m) / len(m)
        cy = sum(y for _, y in m) / len(m)
        glen = sum(math.dist(a, b) for a, b in zip(m, m[1:]))
        gates_all.append(dict(id=int(wid), c=(cx, cy), pts=m, len=glen))
    out_sites = {}
    for name, cfg in SITES.items():
        # Original-lock miter gates span 110 ft (about 34-38 m mapped); Cocoli's rolling gates 55 m.
        wide = cfg['gate'] == 'rolling'
        gates = [g for g in gates_all if in_box(to_ll(*g['c']), cfg['box']) and (g['len'] > 45) == wide]
        # Lock axis: principal direction of the gate centres (the flight is much longer than wide).
        mx = sum(g['c'][0] for g in gates) / len(gates)
        my = sum(g['c'][1] for g in gates) / len(gates)
        sxx = sum((g['c'][0] - mx) ** 2 for g in gates)
        syy = sum((g['c'][1] - my) ** 2 for g in gates)
        sxy = sum((g['c'][0] - mx) * (g['c'][1] - my) for g in gates)
        ang = 0.5 * math.atan2(2 * sxy, sxx - syy)
        ax, ay = math.cos(ang), math.sin(ang)
        # Point the axis from the Pacific (south-east) end toward the lake (north-west).
        if ay < 0:
            ax, ay = -ax, -ay
        for g in gates:
            dx, dy = g['c'][0] - mx, g['c'][1] - my
            g['s'] = dx * ax + dy * ay
            g['t'] = -dx * ay + dy * ax
        gates.sort(key=lambda g: g['t'])
        lanes = []
        for g in gates:
            if lanes and abs(g['t'] - lanes[-1][-1]['t']) < 20:
                lanes[-1].append(g)
            else:
                lanes.append([g])
        site = dict(axis=(ax, ay), lanes=[])
        for li, lane in enumerate(lanes):
            lane.sort(key=lambda g: g['s'])
            t = sum(g['t'] for g in lane) / len(lane)
            groups = []
            for g in lane:
                if groups and g['s'] - groups[-1][-1]['s'] < 60:
                    groups[-1].append(g)
                else:
                    groups.append([g])
            chambers = []
            for a, b in zip(groups, groups[1:]):
                s0 = max(g['s'] for g in a)
                s1 = min(g['s'] for g in b)
                if s1 - s0 > 200:
                    chambers.append((s0, s1))
            if wide and chambers:
                # Cocoli's sea-side gate head is not mapped as lock_gate: the third chamber runs from
                # the mapped lock area's Pacific end (water=lock way) to the lowest mapped head.
                ext = []
                for wid2, (refs2, t2) in ways.items():
                    if t2.get('water') == 'lock' and 'Cocol' in t2.get('name', ''):
                        g2 = pts_of(nodes, refs2) or []
                        ext += [((x - mx) * ax + (y - my) * ay) for x, y in map(to_m, g2)]
                pitch = sum(c1 - c0 for c0, c1 in chambers) / len(chambers)
                low = min(g['s'] for g in groups[0])
                if ext and low - pitch > min(ext) - 5:
                    chambers.insert(0, (low - pitch, low))
                    print(name, 'sea head from lock area: chamber', round(pitch), 'm; lock area starts', round(low - min(ext)), 'm below', file=sys.stderr)
            gate_out = []
            for g in lane:
                gx = mx + ax * g['s'] - ay * t
                gy = my + ay * g['s'] + ax * t
                gate_out.append(dict(id=g['id'], at=to_ll(gx, gy), s=round(g['s'], 1)))
            ch_out = []
            for s0, s1 in chambers:
                a = (mx + ax * s0 - ay * t, my + ay * s0 + ax * t)
                b = (mx + ax * s1 - ay * t, my + ay * s1 + ax * t)
                ch_out.append(dict(a=to_ll(*a), b=to_ll(*b), length=round(s1 - s0, 1)))
            site['lanes'].append(dict(t=round(t, 1), gates=gate_out, chambers=ch_out))
        out_sites[name] = site
        print(name, 'gates', len(gates), 'lanes', [(l['t'], len(l['gates']), [c['length'] for c in l['chambers']]) for l in site['lanes']], file=sys.stderr)
    return out_sites


def mule_tracks(nodes, ways):
    tracks = []
    for wid, (refs, t) in ways.items():
        # Towing-locomotive track: 5 ft (1524 mm) electrified lines along the lock walls.
        if t.get('railway') != 'rail' or t.get('gauge') != '1524' or t.get('electrified') != 'contact_line':
            continue
        g = pts_of(nodes, refs)
        if not g:
            continue
        tracks.append(dict(id=int(wid), service=t.get('service', ''), pts=[[round(x, 7), round(y, 7)] for x, y in g]))
    tracks.sort(key=lambda r: r['id'])
    return tracks


def ring_area_m(pts):
    m = [to_m(p) for p in pts]
    return abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(m, m[1:] + m[:1]))) / 2


def simplify(pts, tol):
    """Douglas-Peucker on metres (closed rings are split at their farthest vertex)."""
    if len(pts) < 4:
        return pts
    if pts[0] == pts[-1]:
        o = to_m(pts[0])
        far = max(range(1, len(pts) - 1), key=lambda k: math.dist(o, to_m(pts[k])))
        return simplify_open(pts[:far + 1], tol)[:-1] + simplify_open(pts[far:], tol)
    return simplify_open(pts, tol)


def simplify_open(pts, tol):
    if len(pts) < 3:
        return pts
    m = [to_m(p) for p in pts]
    keep = [False] * len(m)
    keep[0] = keep[-1] = True
    stack = [(0, len(m) - 1)]
    while stack:
        i, j = stack.pop()
        (x1, y1), (x2, y2) = m[i], m[j]
        L = math.hypot(x2 - x1, y2 - y1) or 1e-9
        best, bi = 0, -1
        for k in range(i + 1, j):
            d = abs((x2 - x1) * (y1 - m[k][1]) - (x1 - m[k][0]) * (y2 - y1)) / L
            if d > best:
                best, bi = d, k
        if best > tol:
            keep[bi] = True
            stack += [(i, bi), (bi, j)]
    return [p for p, k in zip(pts, keep) if k]


def join_rings(segs):
    rings, segs = [], [list(s) for s in segs if len(s) >= 2]
    while segs:
        cur = segs.pop(0)
        changed = True
        while cur[0] != cur[-1] and changed:
            changed = False
            for i, s in enumerate(segs):
                if s[0] == cur[-1]: cur += s[1:]
                elif s[-1] == cur[-1]: cur += s[::-1][1:]
                elif s[-1] == cur[0]: cur = s + cur[1:]
                elif s[0] == cur[0]: cur = s[::-1] + cur[1:]
                else: continue
                segs.pop(i); changed = True; break
        if cur[0] == cur[-1] and len(cur) >= 4:
            rings.append(cur)
    return rings


def vegetation(nodes, ways, rels):
    def kind(t):
        for (k, v), kd in VEG.items():
            if t.get(k) == v:
                return kd
        return None
    out, seen = [], set()
    for wid, (refs, t) in ways.items():
        k = kind(t)
        if k and len(refs) >= 4 and refs[0] == refs[-1]:
            g = pts_of(nodes, refs)
            if g:
                out.append((k, g)); seen.add(wid)
    for rid, (mem, t) in rels.items():
        k = kind(t)
        if not k or t.get('type') != 'multipolygon':
            continue
        segs = []
        for typ, ref, role in mem:
            if typ == 'way' and role in ('outer', '') and ref in ways:
                g = pts_of(nodes, ways[ref][0])
                if g:
                    segs.append(g)
        for ring in join_rings(segs):
            out.append((k, ring))
    res = []
    for k, ring in out:
        if not any(BBOX['minLon'] - 0.01 <= x <= BBOX['maxLon'] + 0.01 and BBOX['minLat'] - 0.01 <= y <= BBOX['maxLat'] + 0.01 for x, y in ring):
            continue
        if ring_area_m(ring[:-1]) < 2500:
            continue
        s = simplify(ring, 4.0)
        if len(s) >= 4:
            res.append(dict(kind=k, closed=True, pts=[[round(x, 6), round(y, 6)] for x, y in s]))
    res.sort(key=lambda r: (r['kind'], r['pts'][0]))
    return res


def terrain_shade(cache):
    """Hill shade of the scene bbox from Terrarium tiles (z14), as an 8-bit grey PNG."""
    from PIL import Image
    import numpy as np
    z = 14
    n = 2 ** z

    def tile_xy(lon, lat):
        x = (lon + 180) / 360 * n
        y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
        return x, y
    x0, y0 = tile_xy(BBOX['minLon'], BBOX['maxLat'])
    x1, y1 = tile_xy(BBOX['maxLon'], BBOX['minLat'])
    tx0, ty0, tx1, ty1 = int(x0), int(y0), int(x1), int(y1)
    W, H = (tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256
    elev = np.zeros((H, W), dtype=np.float32)
    os.makedirs(cache, exist_ok=True)
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            f = Path(cache) / f'{z}_{tx}_{ty}.png'
            if not f.exists():
                url = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{tx}/{ty}.png'
                f.write_bytes(urllib.request.urlopen(url, timeout=60).read())
            a = np.asarray(Image.open(f).convert('RGB'), dtype=np.float32)
            e = a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768
            elev[(ty - ty0) * 256:(ty - ty0 + 1) * 256, (tx - tx0) * 256:(tx - tx0 + 1) * 256] = e
    # Crop to the bbox.
    cx0, cy0 = int((x0 - tx0) * 256), int((y0 - ty0) * 256)
    cx1, cy1 = int((x1 - tx0) * 256), int((y1 - ty0) * 256)
    elev = elev[cy0:cy1, cx0:cx1]
    elev = np.maximum(elev, 0)
    px = 40075016.686 * math.cos(math.radians(LAT0)) / (n * 256)
    gy, gx = np.gradient(elev, px)
    # Light from the north-west, 45 degrees up (the usual map convention).
    az, alt = math.radians(315), math.radians(45)
    # 1.6 and 260 exaggerated a low tropical basin into crumpled mountains: review read the relief as
    # 'lumpy, over-exaggerated terrain … like crumpled clay' with mountain walls beside a 100 px lake,
    # where the real hills are around 200 m (Cerro Ancon). Slope gain 1.0 and contrast 190 keep the
    # ridges readable without turning the canal into a valley (2026-12-07 Panama review).
    slope = np.arctan(np.hypot(gx, gy))
    aspect = np.arctan2(-gx, gy)
    shade = np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect)
    flat = math.sin(alt)
    # 128 = flat ground; darker / lighter than that is relief.
    # Damped by elevation: the first pass still read as 'mountainous' where forest sits over the east
    # ridges, because the same contrast was applied to the highest ground. Above 90 m the shade gain
    # falls off to 0.55, which keeps the ridges legible without modelling a mountain wall on a tropical
    # basin whose real relief is about 200 m (2026-12-07 Panama review).
    # Review of the first damped bake: 'damping above 90 m doesn't show up as flatter tops … the east
    # still reads as 400-800 m relief'. The east ridges sit mostly in 60-90 m, so the ramp starts lower
    # and bites harder: full strength by 120 m, floor 0.45.
    # The review of the 55-120 m ramp: the fake mountains were gone but 'the terrain is now close to
    # flat in about half the frame', with Ancon Hill no longer standing out. Splitting the difference
    # restores low-frequency modelling without the alpine creases.
    damp = 1.0 - 0.48 * np.clip((elev - 75) / 60, 0, 1)
    g = np.clip(128 + (shade - flat) * 190 * damp, 0, 255).astype(np.uint8)
    img = Image.fromarray(g, 'L')
    img = img.resize((max(64, img.width // 2), max(64, img.height // 2)), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, 'PNG', optimize=True)
    stats = dict(min=float(elev.min()), max=float(elev.max()), w=img.width, h=img.height)
    print('terrain', stats, file=sys.stderr)
    return buf.getvalue(), stats


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--osm', nargs='+', required=True)
    ap.add_argument('--terrain-cache', default='/tmp/panama-terrain')
    args = ap.parse_args()
    nodes, ways, rels = load(args.osm)
    sites = locks(nodes, ways)
    tracks = mule_tracks(nodes, ways)
    veg = vegetation(nodes, ways, rels)
    png, tstats = terrain_shade(args.terrain_cache)
    (ROOT / 'public/scenes/panama-canal/data/terrain-shade.png').write_bytes(png)

    def site_ts(name, s):
        cfg = SITES[name]
        lanes = []
        for l in s['lanes']:
            ch = ', '.join(f'{{ a: [{c["a"][0]}, {c["a"][1]}], b: [{c["b"][0]}, {c["b"][1]}], lengthM: {c["length"]} }}' for c in l['chambers'])
            gs = ', '.join(f'{{ osmWay: {g["id"]}, at: [{g["at"][0]}, {g["at"][1]}] }}' for g in l['gates'])
            lanes.append(f'      {{\n        chambers: [{ch}],\n        gates: [{gs}],\n      }}')
        return (f'  {name}: {{\n    widthM: {cfg["width"]},\n    gate: "{cfg["gate"]}",\n    mules: {str(cfg["mules"]).lower()},\n'
                f'    lanes: [\n' + ',\n'.join(lanes) + '\n    ],\n  }')
    track_ts = ',\n'.join(f'  {{ osmWay: {t["id"]}, service: "{t["service"]}", pts: {json.dumps(t["pts"])} }}' for t in tracks)
    ts = f'''/**
 * Panama Canal lock geometry for the Miraflores scene, generated by scripts/build_panama_canal.py
 * from OpenStreetMap (waterway=lock_gate ways, 5 ft electrified towing-locomotive tracks).
 * Do not edit by hand. Evidence and published dimensions: docs/fidelity/panama-canal.md.
 *
 * Chambers run between consecutive gate groups of one lane on the lock axis fitted through the
 * mapped gates; `a` is the Pacific end, `b` the lake end. Widths are the published chamber widths.
 */
import type {{ CanalLockSite, MuleTrack }} from "../renderer/diorama/canal-locks";

export const PANAMA_LOCK_SITES: Record<"miraflores" | "pedroMiguel" | "cocoli", CanalLockSite> = {{
{(','+chr(10)).join(site_ts(k, v) for k, v in sites.items())},
}};

/** Mule (towing locomotive) tracks: OSM railway=rail, gauge=1524, electrified=contact_line. */
export const PANAMA_MULE_TRACKS: MuleTrack[] = [
{track_ts},
];

/** Hill shade (public/scenes/panama-canal/data/terrain-shade.png) covers the scene bbox. */
export const PANAMA_TERRAIN = {{
  url: "/scenes/panama-canal/data/terrain-shade.png",
  bbox: {{ minLat: {BBOX['minLat']}, minLon: {BBOX['minLon']}, maxLat: {BBOX['maxLat']}, maxLon: {BBOX['maxLon']} }},
  /** Terrain Tiles elevation range inside the bbox (m). */
  elevationM: [{round(tstats['min'])}, {round(tstats['max'])}] as [number, number],
}};
'''
    (ROOT / 'src/scenes/panama-locks.ts').write_text(ts)
    mp = ROOT / 'public/scenes/panama-canal/data/map-osm.json'
    data = json.loads(mp.read_text())
    lu = [x for x in data['layers']['landuse'] if x.get('kind') not in ('forest', 'scrub', 'wetland') and not x.get('veg')]
    for v in veg:
        v['veg'] = True
    data['layers']['landuse'] = lu + veg
    # Labels on the lock flights they name: the middle of the mapped chambers.
    centres = {'pa-cocoli': 'cocoli', 'pa-miraflores': 'miraflores', 'pa-pedro': 'pedroMiguel'}
    for lm in data['landmarks']:
        site = sites.get(centres.get(lm['id'], ''))
        if not site:
            continue
        ends = [p for l in site['lanes'] for c in l['chambers'] for p in (c['a'], c['b'])]
        lm['lon'] = round(sum(p[0] for p in ends) / len(ends), 5)
        lm['lat'] = round(sum(p[1] for p in ends) / len(ends), 5)
    # The land polygon stops at the fetch rectangle; past it the background sea showed through
    # (a blue wedge north-west of the scene). Inland is jungle on every side but the Pacific
    # (south-east), so the north and west edges, and the east edge north of the bay, move out 9 km.
    for poly in data['layers']['landPolygons']:
        xs = [x for x, _ in poly['pts']]
        ys = [y for _, y in poly['pts']]
        x0, x1, y1 = min(xs), max(xs), max(ys)
        if x0 > -79.7:
            for p in poly['pts']:
                if p[1] == y1: p[1] = y1 + 0.08
                if p[0] == x0: p[0] = x0 - 0.08
                if p[0] == x1 and p[1] > 8.975: p[0] = x1 + 0.08
    mp.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False))
    print('vegetation', len(veg), 'tracks', len(tracks), file=sys.stderr)


if __name__ == '__main__':
    main()
