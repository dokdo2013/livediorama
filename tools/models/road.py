"""Road vehicles with real-world dimensions (length x width x height in meters)."""
from ldm import Model

CAR_SLOTS = [
    ("body", "#c9ced2", "solid"), ("accent", "#c9ced2", "solid"), ("glass", "#1b242d", "glass"),
    ("trim", "#16191d", "dark"), ("tyre", "#0e0f11", "dark"), ("rim", "#b9bec4", "solid"),
    ("headlight", "#fff6d8", "light"), ("taillight", "#d0231c", "light"), ("sign", "#ffd84a", "light"),
]


def wheels(m, axles, track, r, w):
    for x in axles:
        for side in (1, -1):
            y = side * track / 2
            m.cyl("tyre", (x, y - w / 2, r), (x, y + w / 2, r), r, seg=18)
            m.cyl("rim", (x, y + side * w * 0.3, r), (x, y + side * (w / 2 + 0.01), r), r * 0.62, seg=12)


def car_body(m, L, W, H, profile, wheelbase, r=0.33, ground=0.17, roof_sign=False):
    """profile: list of (x_frac, belt_z_frac, roof_z_frac, roof_width_frac) from nose (0.5) to tail (-0.5).
    The lower body is lofted up to the belt line; the greenhouse (glass) and roof panel sit above it."""
    half = W / 2
    lower, glass, roof = [], [], []
    for xf, belt, top, wf in profile:
        x = xf * L
        zb = ground + (H - ground) * belt
        zt = ground + (H - ground) * top
        taper = 1.0 - 0.22 * max(0.0, (abs(xf) - 0.36) / 0.14) ** 2
        hw = half * taper
        tuck = hw * 0.93
        lower.append([(x, -tuck, ground), (x, -hw, ground + 0.16), (x, -hw, zb - 0.05), (x, -hw * 0.97, zb),
                      (x, hw * 0.97, zb), (x, hw, zb - 0.05), (x, hw, ground + 0.16), (x, tuck, ground)])
        rw = half * wf
        glass.append([(x, -hw * 0.95, zb), (x, -rw, zt - 0.03), (x, rw, zt - 0.03), (x, hw * 0.95, zb)])
        roof.append([(x, -rw, zt - 0.03), (x, -rw * 0.9, zt), (x, rw * 0.9, zt), (x, rw, zt - 0.03)])
    m.loft("body", lower)
    cabin = [(g, r_) for g, r_, p in zip(glass, roof, profile) if p[2] - p[1] > 0.02]
    if cabin:
        m.loft("glass", [c[0] for c in cabin])
        if len(cabin) > 2:
            m.loft("body", [c[1] for c in cabin[1:-1]])
    wheels(m, (wheelbase / 2, -wheelbase / 2), W - 0.26, r, 0.22)
    fx, rx = L / 2, -L / 2
    m.box("trim", fx - 0.16, fx + 0.01, -half * 0.74, half * 0.74, ground, ground + 0.22, bevel=0.03)
    m.box("trim", rx - 0.01, rx + 0.16, -half * 0.74, half * 0.74, ground, ground + 0.22, bevel=0.03)
    zb0 = ground + (H - ground) * profile[0][1]
    for side in (1, -1):
        m.box("headlight", fx - 0.12, fx + 0.015, side * half * 0.42, side * half * 0.80, zb0 - 0.24, zb0 - 0.10)
        m.box("taillight", rx - 0.015, rx + 0.10, side * half * 0.40, side * half * 0.82, zb0 - 0.20, zb0 - 0.06)
        mx = L * 0.14
        m.box("body", mx - 0.09, mx + 0.07, side * (half + 0.02), side * (half + 0.17), zb0 - 0.02, zb0 + 0.10, bevel=0.02)
    if roof_sign:
        zt = ground + (H - ground) * max(p[2] for p in profile)
        m.box("sign", -0.14 - L * 0.03, 0.14 - L * 0.03, -0.24, 0.24, zt, zt + 0.13, bevel=0.03)


def sedan(name="car-sedan", L=4.90, W=1.86, H=1.47, wb=2.84, sign=False):   # Hyundai Sonata class
    m = Model(name, CAR_SLOTS)
    prof = [(0.5, 0.42, 0.42, 0.8), (0.44, 0.50, 0.50, 0.8), (0.24, 0.56, 0.58, 0.78), (0.10, 0.60, 0.97, 0.74),
            (-0.06, 0.61, 1.0, 0.74), (-0.22, 0.62, 0.96, 0.73), (-0.36, 0.63, 0.66, 0.76), (-0.46, 0.60, 0.60, 0.8), (-0.5, 0.50, 0.50, 0.8)]
    car_body(m, L, W, H, prof, wb, roof_sign=sign)
    return m.export({"length": L, "width": W, "height": H, "class": "car"})


def suv(name="car-suv", L=4.80, W=1.90, H=1.70, wb=2.76):   # Kia Sorento class
    m = Model(name, CAR_SLOTS)
    prof = [(0.5, 0.48, 0.48, 0.82), (0.45, 0.56, 0.56, 0.82), (0.25, 0.60, 0.62, 0.8), (0.12, 0.62, 0.98, 0.78),
            (-0.10, 0.63, 1.0, 0.78), (-0.34, 0.64, 0.98, 0.77), (-0.47, 0.64, 0.80, 0.78), (-0.5, 0.52, 0.52, 0.82)]
    car_body(m, L, W, H, prof, wb, r=0.37, ground=0.20)
    return m.export({"length": L, "width": W, "height": H, "class": "car"})


def van(name="car-van", L=5.25, W=1.92, H=1.97, wb=3.27):   # Hyundai Staria class
    m = Model(name, CAR_SLOTS)
    prof = [(0.5, 0.40, 0.40, 0.84), (0.46, 0.52, 0.56, 0.84), (0.34, 0.56, 0.96, 0.82), (0.10, 0.56, 1.0, 0.82),
            (-0.30, 0.57, 1.0, 0.82), (-0.47, 0.58, 0.97, 0.82), (-0.5, 0.50, 0.60, 0.84)]
    car_body(m, L, W, H, prof, wb, r=0.35, ground=0.19)
    return m.export({"length": L, "width": W, "height": H, "class": "car"})


BUS_SLOTS = [
    ("body", "#3f73c9", "solid"), ("accent", "#f4f6f8", "solid"), ("glass", "#1b242d", "glass"),
    ("trim", "#16191d", "dark"), ("tyre", "#0e0f11", "dark"), ("rim", "#b9bec4", "solid"),
    ("headlight", "#fff6d8", "light"), ("taillight", "#d0231c", "light"), ("roof", "#e8ebee", "solid"),
]


def bus(name, L, W, H, axles, floor, coach=False):
    m = Model(name, BUS_SLOTS)
    hw = W / 2
    g = 0.30
    belt = floor + (0.95 if not coach else 1.05)
    top = H - 0.28
    m.box("body", -L / 2, L / 2, -hw, hw, g, belt, bevel=0.06)
    m.box("glass", -L / 2 + 0.02, L / 2 - 0.02, -hw + 0.01, hw - 0.01, belt, top)
    m.box("roof", -L / 2, L / 2, -hw, hw, top, H - 0.12, bevel=0.10)
    n = int(L / 1.45)
    for i in range(n + 1):                                   # window pillars
        x = -L / 2 + 0.3 + i * (L - 0.9) / n
        for side in (1, -1):
            m.box("accent" if coach else "body", x - 0.05, x + 0.05, side * (hw - 0.005), side * (hw + 0.012), belt, top)
    for side in (1, -1):                                     # flank stripe
        m.box("accent", -L / 2 + 0.2, L / 2 - 0.2, side * (hw - 0.002), side * (hw + 0.012), belt - 0.34, belt - 0.12)
    if not coach:
        for x in (L / 2 - 1.5, 0.2):                         # kerb-side doors (right = -Y)
            m.box("glass", x - 0.55, x + 0.55, -hw - 0.014, -hw + 0.01, g + 0.12, top - 0.05)
        m.box("roof", -L * 0.30, L * 0.05, -hw * 0.7, hw * 0.7, H - 0.12, H, bevel=0.05)     # gas tanks / battery housing
        m.box("roof", L * 0.18, L * 0.36, -hw * 0.62, hw * 0.62, H - 0.12, H - 0.02, bevel=0.05)  # air conditioner
    else:
        m.box("roof", -L * 0.12, L * 0.16, -hw * 0.6, hw * 0.6, H - 0.12, H, bevel=0.06)
        m.box("glass", L / 2 - 1.25, L / 2 - 0.35, -hw - 0.014, -hw + 0.01, g + 0.15, top - 0.05)
    m.box("glass", L / 2 - 0.02, L / 2 + 0.012, -hw + 0.12, hw - 0.12, belt - 0.42, top)
    m.box("glass", -L / 2 - 0.012, -L / 2 + 0.02, -hw + 0.2, hw - 0.2, belt + 0.05, top - 0.05)
    m.box("trim", L / 2 - 0.1, L / 2 + 0.04, -hw, hw, g - 0.04, g + 0.24, bevel=0.03)
    m.box("trim", -L / 2 - 0.04, -L / 2 + 0.1, -hw, hw, g - 0.04, g + 0.24, bevel=0.03)
    for side in (1, -1):
        m.box("headlight", L / 2 - 0.02, L / 2 + 0.02, side * (hw - 0.55), side * (hw - 0.12), g + 0.34, g + 0.52)
        m.box("taillight", -L / 2 - 0.02, -L / 2 + 0.02, side * (hw - 0.4), side * (hw - 0.1), g + 0.5, g + 1.1)
        m.box("trim", L / 2 - 0.25, L / 2 - 0.05, side * (hw + 0.02), side * (hw + 0.30), belt + 0.2, belt + 0.55, bevel=0.03)
    wheels(m, axles, W - 0.34, 0.50, 0.30)
    return m.export({"length": L, "width": W, "height": H, "class": "bus"})


TRUCK_SLOTS = [
    ("cab", "#f2f0ea", "solid"), ("box", "#1f3a6e", "solid"), ("glass", "#1b242d", "glass"),
    ("chassis", "#22262b", "dark"), ("tyre", "#0e0f11", "dark"), ("rim", "#8f959b", "solid"),
    ("headlight", "#fff6d8", "light"), ("taillight", "#d0231c", "light"), ("metal", "#aeb4ba", "solid"),
]


def tractor(m, x_front, cab_len=2.25, W=2.49, H=3.55):
    """Cab-over tractor unit (Hyundai Xcient class) with its nose at x_front. Returns the fifth-wheel x."""
    hw = W / 2
    x0 = x_front - cab_len
    m.box("cab", x0, x_front, -hw, hw, 0.95, H - 0.35, bevel=0.10)
    m.box("cab", x0 + 0.1, x_front - 0.25, -hw + 0.05, hw - 0.05, H - 0.40, H, bevel=0.14)
    m.box("glass", x_front - 0.03, x_front + 0.012, -hw + 0.14, hw - 0.14, 2.05, 2.95)
    for side in (1, -1):
        m.box("glass", x_front - 1.15, x_front - 0.25, side * (hw - 0.01), side * (hw + 0.012), 2.05, 2.85)
        m.box("headlight", x_front - 0.02, x_front + 0.02, side * (hw - 0.5), side * (hw - 0.1), 1.02, 1.25)
        m.box("chassis", x_front - 0.35, x_front - 0.15, side * (hw + 0.03), side * (hw + 0.33), 2.2, 2.9, bevel=0.03)
    m.box("chassis", x_front - 0.12, x_front + 0.05, -hw, hw, 0.42, 0.98, bevel=0.04)
    m.box("chassis", x0 - 3.6, x_front - 0.3, -0.45, 0.45, 0.72, 1.0)
    m.box("metal", x0 - 0.55, x0 - 0.1, -hw + 0.1, -0.5, 0.55, 1.1, bevel=0.05)
    m.box("metal", x0 - 0.55, x0 - 0.1, 0.5, hw - 0.1, 0.55, 1.1, bevel=0.05)
    wheels(m, (x_front - 1.35,), W - 0.32, 0.52, 0.32)
    for x in (x0 - 1.9, x0 - 3.2):
        wheels(m, (x,), W - 0.62, 0.52, 0.56)
    return x0 - 2.55


def container_truck(name, feet=40):
    m = Model(name, TRUCK_SLOTS)
    box_len = 12.19 if feet == 40 else 6.06
    L = 16.6 if feet == 40 else 10.6
    fifth = tractor(m, L / 2)
    bx1 = fifth + 1.25
    bx0 = bx1 - box_len
    m.box("chassis", bx0 - 0.1, bx1, -0.5, 0.5, 1.05, 1.28)
    m.box("box", bx0, bx1, -1.219, 1.219, 1.30, 1.30 + 2.59)            # ISO container: 8 ft wide, 8 ft 6 in high
    ribs = int(box_len / 0.28)
    for i in range(ribs):                                                # corrugated side panels
        x = bx0 + 0.12 + i * (box_len - 0.24) / ribs
        for side in (1, -1):
            m.box("box", x, x + 0.11, side * 1.219, side * 1.245, 1.42, 3.78)
    for cx in (bx0, bx1 - 0.16):                                         # corner posts
        for side in (1, -1):
            m.box("chassis", cx, cx + 0.16, side * 1.06, side * 1.235, 1.30, 3.90)
    m.box("metal", bx0 - 0.03, bx0 + 0.01, -1.1, 1.1, 1.42, 3.78)        # doors and locking bars
    for dy in (-0.55, 0.0, 0.55):
        m.cyl("chassis", (bx0 - 0.04, dy, 1.45), (bx0 - 0.04, dy, 3.75), 0.025, seg=6)
    for x in ((bx0 + 1.2, bx0 + 2.5, bx0 + 3.8) if feet == 40 else (bx0 + 1.0, bx0 + 2.3)):
        wheels(m, (x,), 2.49 - 0.62, 0.52, 0.56)
    for side in (1, -1):
        m.box("taillight", bx0 - 0.12, bx0 - 0.08, side * 0.7, side * 1.1, 0.95, 1.12)
    return m.export({"length": L, "width": 2.49, "height": 3.9, "class": "truck"})


def tank_truck(name="truck-tank"):
    m = Model(name, TRUCK_SLOTS)
    L = 14.8
    fifth = tractor(m, L / 2)
    tx1 = fifth + 1.3
    tx0 = tx1 - 10.6
    m.box("chassis", tx0, tx1, -0.5, 0.5, 1.05, 1.25)
    m.cyl("metal", (tx0 + 0.25, 0, 2.35), (tx1 - 0.25, 0, 2.35), 1.12, seg=24)
    m.cyl("metal", (tx0, 0, 2.35), (tx0 + 0.25, 0, 2.35), 0.85, 1.12, seg=24)
    m.cyl("metal", (tx1 - 0.25, 0, 2.35), (tx1, 0, 2.35), 1.12, 0.85, seg=24)
    for x in (tx0 + 2.2, tx0 + 5.3, tx0 + 8.4):
        m.cyl("chassis", (x, 0, 3.4), (x, 0, 3.58), 0.32, seg=12)        # manhole covers
        m.cyl("box", (x - 0.03, 0, 2.35), (x + 0.03, 0, 2.35), 1.135, seg=24)   # coloured bands
    m.box("chassis", tx0 + 0.6, tx1 - 0.6, -0.25, 0.25, 3.45, 3.5)       # catwalk
    for x in (tx0 + 1.2, tx0 + 2.5, tx0 + 3.8):
        wheels(m, (x,), 2.49 - 0.62, 0.52, 0.56)
    return m.export({"length": L, "width": 2.49, "height": 3.6, "class": "truck"})


def delivery_truck(name="truck-box"):   # 1-ton cab-over with box body (Hyundai Porter class)
    m = Model(name, TRUCK_SLOTS)
    L, W = 5.1, 1.74
    hw = W / 2
    m.box("cab", L / 2 - 1.55, L / 2, -hw, hw, 0.55, 1.95, bevel=0.12)
    m.box("glass", L / 2 - 0.03, L / 2 + 0.012, -hw + 0.1, hw - 0.1, 1.2, 1.82)
    for side in (1, -1):
        m.box("glass", L / 2 - 1.2, L / 2 - 0.35, side * (hw - 0.01), side * (hw + 0.012), 1.2, 1.8)
        m.box("headlight", L / 2 - 0.02, L / 2 + 0.02, side * (hw - 0.4), side * (hw - 0.08), 0.75, 0.92)
        m.box("taillight", -L / 2 - 0.02, -L / 2 + 0.02, side * (hw - 0.3), side * (hw - 0.05), 0.7, 0.85)
    m.box("chassis", -L / 2, L / 2 - 0.3, -0.4, 0.4, 0.45, 0.7)
    m.box("box", -L / 2, L / 2 - 1.62, -hw - 0.03, hw + 0.03, 0.72, 2.55, bevel=0.03)
    wheels(m, (L / 2 - 0.95, -L / 2 + 1.15), W - 0.24, 0.32, 0.2)
    return m.export({"length": L, "width": W, "height": 2.55, "class": "truck"})


def build():
    sedan("car-sedan")
    sedan("car-taxi", sign=True)
    suv("car-suv")
    van("car-van")
    bus("bus-city", 10.95, 2.49, 3.22, (10.95 / 2 - 2.55, -10.95 / 2 + 3.2), 0.38)     # 11 m low-floor city bus
    bus("bus-coach", 12.0, 2.495, 3.52, (6.0 - 2.75, -6.0 + 3.35), 1.2, coach=True)      # 12 m express coach
    container_truck("truck-container-40", 40)
    container_truck("truck-container-20", 20)
    tank_truck()
    delivery_truck()
