"""Rail vehicles with real-world dimensions (meters). +X is the leading end."""
from ldm import Model, Shell

SLOTS = [
    ("body", "#edf2f7", "solid"), ("stripe", "#0e4da4", "solid"), ("glass", "#18212b", "glass"),
    ("roof", "#c9d0d6", "solid"), ("under", "#23272c", "dark"), ("headlight", "#fff6d8", "light"),
    ("taillight", "#d0231c", "light"), ("nose", "#1e3a5f", "solid"), ("load", "#2d6a9f", "solid"),
    # Upper body above the waist stripe (E5/E7-style two-tone).
    ("belt", "#edf2f7", "solid"),
]


def stations(L, W, H, floor, nf, nr, taper, drop, extra=()):
    xs = {-L / 2, L / 2}
    steps = 10
    for i in range(steps + 1):
        if nf > 0:
            xs.add(L / 2 - nf * i / steps)
        if nr > 0:
            xs.add(-L / 2 + nr * i / steps)
    xs.update(extra)
    out = []
    for x in sorted(xs):
        u = 0.0
        if nf > 0 and x > L / 2 - nf:
            u = (x - (L / 2 - nf)) / nf
        if nr > 0 and x < -L / 2 + nr:
            u = ((-L / 2 + nr) - x) / nr
        ry = W / 2 * (1 - taper * u ** 2.0)
        zt = floor + (H - floor) * (1 - drop * u ** 1.7)
        zb = floor + 0.3 * drop * u ** 2
        out.append((x, ry, zb, zt))
    return out


def bogies(m, xs, gauge=1.435, r=0.43):
    for x in xs:
        m.box("under", x - 1.5, x + 1.5, -1.05, 1.05, 0.35, 0.85, bevel=0.05)
        for ax in (x - 1.0, x + 1.0):
            for s in (1, -1):
                y = s * gauge / 2
                m.cyl("under", (ax, y - 0.07, r), (ax, y + 0.07, r), r, seg=14)


def pantograph(m, x, H):
    m.box("under", x - 1.0, x + 1.0, -0.6, 0.6, H - 0.02, H + 0.12)
    m.cyl("under", (x - 0.8, 0, H + 0.1), (x + 0.1, 0, H + 1.15), 0.05, seg=6)
    m.cyl("under", (x + 0.1, 0, H + 1.15), (x - 0.35, 0, H + 0.62), 0.04, seg=6)
    m.box("under", x - 0.02, x + 0.22, -0.95, 0.95, H + 1.13, H + 1.2)


def car(name, L, W, H, nf=0.0, nr=0.0, floor=0.55, power=5.0, taper=0.80, drop=0.62,
        panto=False, windows=True, lights=True):
    m = Model(name, SLOTS)
    bx0 = -L / 2 + (nr + 0.4 if nr else 0.7)
    bx1 = L / 2 - (nf + 0.4 if nf else 0.7)
    extra = [bx0, bx1]
    if nf:
        extra += [L / 2 - nf * 0.72, L / 2 - nf * 0.30, L / 2 - nf * 0.4]
    if nr:
        extra += [-L / 2 + nr * 0.72, -L / 2 + nr * 0.30, -L / 2 + nr * 0.4]
    sh = Shell(stations(L, W, H, floor, nf, nr, taper, drop, extra), power=power)
    sh.loft(m, "body")
    sh.band(m, "roof", 0.88, 1.0, k=1.006)
    sh.band(m, "under", 0.0, 0.10)
    # Two-tone liveries (E5/E7): everything from the stripe up to the roof in `belt`.
    # The default equals `body`, so single-colour stock is unchanged.
    sh.band(m, "belt", 0.46, 0.88, k=1.004, x0=-L / 2 + nr * 0.4, x1=L / 2 - nf * 0.4)
    sh.band(m, "stripe", 0.36, 0.46, x0=-L / 2 + nr * 0.4, x1=L / 2 - nf * 0.4)
    if windows:
        sh.band(m, "glass", 0.54, 0.76, x0=bx0, x1=bx1)
    for sign, n in ((1, nf), (-1, nr)):
        if not n:
            continue
        tip = sign * L / 2
        sh.band(m, "nose", 0.10, 0.50, x0=min(tip, tip - sign * n), x1=max(tip, tip - sign * n))
        a, b = tip - sign * n * 0.72, tip - sign * n * 0.30
        sh.band(m, "glass", 0.56, 0.84, x0=min(a, b), x1=max(a, b), k=1.014)
        if lights:
            xh = tip - sign * n * 0.22
            ry, zb, _ = sh.at(xh)
            for s in (1, -1):
                m.box("headlight" if sign > 0 else "taillight", xh - 0.22, xh + 0.22, s * ry * 0.45, s * ry * 1.0, zb + 0.35, zb + 0.6)
    front = L / 2 - max(2.8, nf * 0.6)
    rear = -L / 2 + max(2.8, nr * 0.6)
    bogies(m, (front, rear))
    m.box("under", rear + 2.2, front - 2.2, -W * 0.40, W * 0.40, 0.25, floor + 0.05)
    if panto:
        pantograph(m, -L * 0.18, H)
    return m.export({"length": L, "width": W, "height": H, "class": "rail"})


def container_wagon(name="train-container-wagon", L=14.6):
    m = Model(name, SLOTS)
    m.box("under", -L / 2, L / 2, -1.3, 1.3, 0.85, 1.15)
    bogies(m, (L / 2 - 2.0, -L / 2 + 2.0))
    b0, b1 = -6.095, 6.095
    m.box("load", b0, b1, -1.219, 1.219, 1.17, 1.17 + 2.59)
    ribs = 40
    for i in range(ribs):
        x = b0 + 0.12 + i * (12.19 - 0.24) / ribs
        for s in (1, -1):
            m.box("load", x, x + 0.12, s * 1.219, s * 1.245, 1.3, 3.65)
    for cx in (b0, b1 - 0.16):
        for s in (1, -1):
            m.box("under", cx, cx + 0.16, s * 1.06, s * 1.235, 1.17, 3.78)
    return m.export({"length": L, "width": 2.6, "height": 3.78, "class": "rail"})


def build():
    # KTX-I: 22.5 m power car (4.1 m high), 18.7 m articulated trailers
    car("train-ktx-power", 22.5, 2.81, 4.10, nf=6.5, panto=True, windows=False)
    car("train-ktx-car", 18.7, 2.90, 3.48)
    # Distributed-power EMU end car (KTX-Eum / ITX class)
    car("train-emu-end", 23.5, 3.15, 3.90, nf=3.4, taper=0.55, drop=0.5)
    car("train-emu-car", 23.0, 3.15, 3.90, panto=True)
    # N700-series Shinkansen: 27.35 m end car with a 10.7 m nose, 25 m intermediate cars
    car("train-shinkansen-end", 27.35, 3.36, 3.60, nf=10.7, taper=0.86, drop=0.70)
    car("train-shinkansen-car", 25.0, 3.36, 3.60, panto=True)
    # Seoul metro 20 m commuter stock
    car("train-metro-end", 19.6, 3.12, 3.75, nf=0.7, power=8.0, taper=0.10, drop=0.08)
    car("train-metro-car", 19.5, 3.12, 3.75, power=8.0, panto=True)
    # Electric locomotive and loco-hauled coach
    car("train-loco", 19.6, 3.00, 3.86, nf=1.4, nr=1.4, power=6.0, taper=0.22, drop=0.25, panto=True, windows=False)
    car("train-coach", 23.5, 2.95, 3.70, power=6.0)
    container_wagon()
