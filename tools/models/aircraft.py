"""Airliners from published dimensions (length, wingspan, fuselage width, tail height; meters).
+X is the nose, the aircraft stands on its landing gear with z = 0 at the ground."""
import math
from ldm import Model, Shell

SLOTS = [
    ("fuselage", "#f7fafd", "solid"), ("belly", "#d0dae4", "solid"), ("tail", "#0b6e87", "solid"),
    ("tailAccent", "#5cc8f0", "solid"), ("wings", "#d8e1ea", "solid"), ("engine", "#c8d3df", "solid"),
    ("glass", "#141b23", "glass"), ("gear", "#1a1d21", "dark"), ("metal", "#8e959c", "solid"),
]


def fuselage_stations(L, fw, fh, zb0, nose_k, tail_k, extra=()):
    nl, tl = nose_k * fw, tail_k * fw
    top = zb0 + fh
    xs = set(extra) | {L / 2 - nl, -L / 2 + tl}
    for i in range(11):
        xs.add(L / 2 - nl * (i / 10) ** 1.6)
        xs.add(-L / 2 + tl * i / 10)
    out = []
    for x in sorted(xs):
        if x > L / 2 - nl + 1e-9:
            u = (L / 2 - x) / nl                               # 0 at the tip
            s = max(0.03, math.sqrt(max(0.0, u * (2 - u))))
            cz = zb0 + fh / 2 - 0.14 * fh * (1 - u) ** 2        # the nose droops
            out.append((x, fw / 2 * s, cz - fh / 2 * s, cz + fh / 2 * s))
        elif x < -L / 2 + tl - 1e-9:
            v = ((-L / 2 + tl) - x) / tl                        # the tail cone sweeps up
            sy = 1 - 0.92 * v ** 1.4
            sz = 1 - 0.80 * v ** 1.5
            zt = top - 0.04 * fh * v
            out.append((x, fw / 2 * sy, zt - fh * sz, zt))
        else:
            out.append((x, fw / 2, zb0, top))
    return out, nl, tl


def wing(m, slot, x_le, z_root, semi, cr, ct, sweep, dihedral, kink=0.32, kink_chord=0.6, thick=0.12):
    """Left wing (toward +Y). Returns pos(eta) -> (x_leading_edge, y, z, chord)."""
    ck = cr * kink_chord
    ts, td = math.tan(math.radians(sweep)), math.tan(math.radians(dihedral))

    def pos(eta):
        y = eta * semi
        c = cr + (ck - cr) * eta / kink if eta < kink else ck + (ct - ck) * (eta - kink) / (1 - kink)
        return x_le - y * ts, y, z_root + y * td, c

    secs = []
    for eta in sorted({0.0, kink, 0.55, 0.8, 1.0}):
        x, y, z, c = pos(eta)
        t = thick * c
        secs.append([(x, y, z), (x - 0.3 * c, y, z + 0.5 * t), (x - 0.7 * c, y, z + 0.32 * t), (x - c, y, z + 0.04 * t),
                     (x - 0.7 * c, y, z - 0.12 * t), (x - 0.3 * c, y, z - 0.3 * t)])
    m.loft(slot, secs)
    return pos


def fin(m, x_le, z0, height, chord, sweep=40.0, split=0.5):
    ts = math.tan(math.radians(sweep))

    def sec(f):
        z = z0 + height * f
        c = chord * (1 - 0.62 * f)
        x = x_le - height * f * ts
        t = 0.05 * c
        return [(x, 0, z), (x - 0.35 * c, t, z), (x - c, 0, z), (x - 0.35 * c, -t, z)]

    m.loft("tail", [sec(f) for f in (0.0, split * 0.5, split)])
    m.loft("tailAccent", [sec(f) for f in (split, (split + 1) / 2, 1.0)])


def engine(m, x_front, y, zc, d, wing_z):
    r, ln = d / 2, d * 1.75
    m.cyl("engine", (x_front, y, zc), (x_front - 0.12 * ln, y, zc), r * 0.90, r, seg=20)
    m.cyl("engine", (x_front - 0.12 * ln, y, zc), (x_front - 0.62 * ln, y, zc), r, seg=20)
    m.cyl("engine", (x_front - 0.62 * ln, y, zc), (x_front - 0.84 * ln, y, zc), r, r * 0.62, seg=20)
    m.cyl("metal", (x_front - 0.84 * ln, y, zc), (x_front - ln, y, zc), r * 0.5, r * 0.18, seg=14)
    m.cyl("gear", (x_front - 0.05 * ln, y, zc), (x_front + 0.01, y, zc), r * 0.80, seg=20)     # fan face
    m.cyl("metal", (x_front - 0.04 * ln, y, zc), (x_front + 0.05 * ln, y, zc), r * 0.24, r * 0.03, seg=10)   # spinner
    m.box("engine", x_front - 0.80 * ln, x_front - 0.18 * ln, y - 0.07 * d, y + 0.07 * d, zc + r * 0.7, wing_z + 0.05)   # pylon


def gear_leg(m, x, y, z_top, wheels, r, w):
    m.cyl("metal", (x, y, r), (x, y, z_top), 0.07 + r * 0.12, seg=8)
    pairs = wheels // 2
    for i in range(pairs):
        dx = (i - (pairs - 1) / 2) * r * 2.3
        for s in (1, -1):
            m.cyl("gear", (x + dx, y + s * w * 0.15, r), (x + dx, y + s * w * 1.15, r), r, seg=12)


def airliner(name, L, span, fw, tail_h, engines=2, fh=None, eng_d=2.2, sweep=27.0, gear=1.7,
             nose_k=1.7, tail_k=3.0, wing_at=0.30, hump=False, main_wheels=4, icao=()):
    fh = fh or fw
    m = Model(name, SLOTS)
    zb0 = gear
    top = zb0 + fh
    win_x1 = L / 2 - nose_k * fw * 0.9
    win_x0 = -L / 2 + tail_k * fw * 0.8
    cock_a, cock_b = L / 2 - nose_k * fw * 0.62, L / 2 - nose_k * fw * 0.30
    st, nl, tl = fuselage_stations(L, fw, fh, zb0, nose_k, tail_k, extra=(win_x0, win_x1, cock_a, cock_b))
    body = Shell(st, power=2.0, n=24)
    body.loft(m, "fuselage")
    body.band(m, "belly", 0.0, 0.30, samples=6)
    decks = (0.42, 0.66) if fh > fw * 1.1 else ((0.56,) if not hump else (0.52,))
    for f in decks:                                                        # cabin window lines
        body.band(m, "glass", f, f + 0.035, x0=win_x0, x1=win_x1, k=1.004, samples=1)
    body.band(m, "glass", 0.60, 0.80, x0=cock_a, x1=cock_b, k=1.012)       # flight deck windows
    if hump:                                                               # 747 upper deck
        xs = [L / 2 - 0.05 * L - 0.37 * L * i / 12 for i in range(13)]
        hs = []
        for i, x in enumerate(xs):
            s = math.sin(math.pi * min(1.0, (i / 12) * 1.15 + 0.08)) ** 0.5 if i < 12 else 0.05
            hs.append((x, fw * 0.36 * max(s, 0.05), top - 0.45 * fh, top - 0.2 * fh + 0.42 * fh * max(s, 0.05)))
        up = Shell(hs, power=2.0, n=16)
        up.loft(m, "fuselage")
        up.band(m, "glass", 0.62, 0.70, x0=xs[9], x1=xs[2], k=1.006, samples=1)

    semi = span / 2
    cr, ct = 0.20 * span, 0.045 * span
    x_le = L / 2 - wing_at * L
    z_w = zb0 + 0.22 * fh
    mark = m.mark()
    pos = wing(m, "wings", x_le, z_w, semi, cr, ct, sweep, 5.5)
    xt, yt, zt, c_t = pos(1.0)                                             # winglet
    m.loft("tail", [[(xt - 0.1 * c_t, yt, zt), (xt - 0.5 * c_t, yt + 0.02, zt + 0.02), (xt - c_t, yt, zt)],
                    [(xt - 0.9 * c_t, yt + 0.012 * span, zt + 0.035 * span), (xt - 1.15 * c_t, yt + 0.02 + 0.012 * span, zt + 0.035 * span),
                     (xt - 1.4 * c_t, yt + 0.012 * span, zt + 0.035 * span)]])
    for eta in ((0.33,) if engines == 2 else (0.31, 0.60)):
        xe, ye, ze, ce = pos(eta)
        zc = max(eng_d / 2 + 0.55, ze - 0.56 * eng_d)
        engine(m, xe + eng_d * 1.75 * 0.55, ye, zc, eng_d, ze)
    gy = max(fw * 0.72, span * 0.085)
    gear_leg(m, x_le - 0.60 * cr, gy, z_w + 0.2, main_wheels, 0.55 if fw < 4.5 else 0.68, 0.45 if fw < 4.5 else 0.55)
    if engines == 4:
        gear_leg(m, x_le - 0.72 * cr, fw * 0.28, zb0 + 0.3, main_wheels, 0.68, 0.55)
    x_ls = -L / 2 + 0.165 * L                                              # tailplane
    crs = 0.115 * L
    wing(m, "wings", x_ls, top - 0.45 * fh, 0.20 * span, crs, 0.35 * crs, 33.0, 7.0, kink=0.5, kink_chord=0.675, thick=0.09)
    m.mirror_y(mark)
    fin_h = tail_h - top + 0.25 * fh
    fin_c = 0.17 * L
    # Sweep the fin as far as it goes without overhanging the tail cone.
    fin_sweep = min(40.0, math.degrees(math.atan(max(0.1, (0.21 * L - 0.38 * fin_c) / fin_h))))
    fin(m, -L / 2 + 0.21 * L, top - 0.25 * fh, fin_h, fin_c, sweep=fin_sweep)
    gear_leg(m, L / 2 - 0.115 * L, 0.0, zb0 + 0.3, 2, 0.38 if fw < 4.5 else 0.5, 0.3)
    return m.export({"length": L, "width": span, "height": tail_h, "class": "aircraft", "icao": list(icao)})


def build():
    airliner("aircraft-a320", 37.57, 35.80, 3.95, 11.76, eng_d=2.3, gear=1.75, icao=("A320", "A20N", "A319", "A19N"))
    airliner("aircraft-a321", 44.51, 35.80, 3.95, 11.76, eng_d=2.3, gear=1.75, icao=("A321", "A21N"))
    airliner("aircraft-b738", 39.50, 35.79, 3.76, 12.50, eng_d=2.1, gear=1.55, icao=("B738", "B737", "B739", "B38M", "B39M"))
    airliner("aircraft-a333", 63.66, 60.30, 5.64, 16.79, eng_d=3.1, sweep=30.0, gear=2.3, main_wheels=4, icao=("A333", "A332", "A339"))
    airliner("aircraft-a359", 66.80, 64.75, 5.96, 17.05, eng_d=3.6, sweep=32.0, gear=2.4, main_wheels=4, icao=("A359", "A35K"))
    airliner("aircraft-b789", 62.80, 60.12, 5.77, 17.02, eng_d=3.4, sweep=32.0, gear=2.3, main_wheels=4, icao=("B789", "B788", "B78X"))
    airliner("aircraft-b77w", 73.90, 64.80, 6.20, 18.50, eng_d=3.9, sweep=31.6, gear=2.6, main_wheels=6, icao=("B77W", "B77L", "B772", "B773"))
    airliner("aircraft-b748", 76.30, 68.40, 6.50, 19.40, engines=4, eng_d=3.2, sweep=37.5, gear=2.5, hump=True, main_wheels=4,
             icao=("B748", "B744", "B74F"))
    airliner("aircraft-a388", 72.72, 79.75, 7.14, 24.09, engines=4, fh=8.41, eng_d=3.15, sweep=33.5, gear=2.2, main_wheels=6,
             tail_k=2.7, icao=("A388",))
