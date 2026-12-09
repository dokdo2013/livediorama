#!/usr/bin/env python3
"""LiveDiorama ADS-B egress relay.

Cloudflare Pages Functions cannot reach the free ADS-B feeds any more (measured 2026-12-07 from a
Worker: opendata.adsb.fi 403, airplanes.live 403, api.adsb.lol 429 after the shared-IP daily quota,
OpenSky api + auth hosts time out). This tiny relay runs on an always-on home host whose egress IP
the feeds accept, and is published through a dedicated Cloudflare Tunnel (unix socket origin, no
TCP port is opened locally).

Serving model (2026-12-07 rework):
  * Requests never wait on upstream. A background poller refreshes every scene that was requested in
    the last WATCH_SEC seconds, oldest first, one upstream call at a time with >= MIN_SPACING
    between calls (adsb.fi asks for <= 1 req/s). A request is answered from that cache at once.
    Before, every request queued behind one lock, so 8 airports polled together made the last ones
    wait > 8 s and the Worker aborted them (incheon/frankfurt came back empty).
  * A cold scene (first request) waits up to COLD_WAIT_SEC for the poller, which serves cold scenes
    first.
  * Sources: adsb.fi first; adsb.lol when adsb.fi fails or is backing off after a 429/5xx, and to
    cross-check an empty adsb.fi answer at most once per LOL_EMPTY_RECHECK_SEC per scene. adsb.lol
    calls from this IP are capped at LOL_DAILY_CAP per UTC day.
  * Every response carries `errors` (per source), `ageSec` and `source`, so the Worker can report why
    a scene is empty.

Hardening:
  * Signed requests only: X-Relay-Ts (unix seconds, +-120 s) and X-Relay-Sig.
      v1 (fixed scene table):  HMAC-SHA256(secret, f"{ts}\\n{scene}")
      v2 (coords signed):      HMAC-SHA256(secret, f"{ts}\\n{scene}\\n{lat}\\n{lon}\\n{dist}") with the
                               exact lat/lon/dist query strings; radius <= MAX_DIST nm, at most
                               MAX_SCENES distinct scenes. New airport scenes then need no relay change.
  * Upstream load is bounded by the poller: <= 1 call per MIN_SPACING seconds in total.

Korea National ITS (2026-12-07): GET /v1/its?scene=<busan scene> returns the raw ITS trafficInfo
JSON for a fixed bbox table (ITS_SCENES), signed HMAC-SHA256(secret, f"{ts}\nits\n{scene}"). The
ITS key lives next to the relay secret (ITS_KEY_FILE, default <secret dir>/its_key, 0600) and never
leaves this host. The key allows 1,000 calls per month in total, so the relay is demand-driven,
caches each scene for ITS_TTL_SEC (100 min: 2 scenes x 14.4/day x 31 = 893 calls/month), backs off ITS_FAIL_BACKOFF_SEC after a failure, and
paces itself against ITS_MONTHLY_CAP (900): on a KST day it may spend at most
ceil((cap - calls before today) / days left in the month incl. today). When the pace is used up it
serves the cached copy up to ITS_MAX_SERVE_SEC (150 min, the Worker's freshness limit) old.
Counters persist in ITS_STATE_FILE so restarts cannot reset the budget.

Run: RELAY_SOCKET=/path/relay.sock RELAY_SECRET_FILE=/path/secret python3 -I relay.py
"""
import hashlib
import hmac
import calendar
import json
import math
import os
import re
import socketserver
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlparse

SCENES = {
    "incheon-airport": (37.460, 126.442, 24),
    "san-francisco-airport": (37.618, -122.376, 24),
    "london-heathrow": (51.471, -0.461, 24),
    "singapore-changi": (1.3598, 103.9915, 24),
    "dubai-airport": (25.253, 55.366, 24),
    "sao-paulo-gru": (-23.4300, -46.4745, 24),
    "istanbul-airport": (41.2753, 28.7519, 24),
    "tokyo-haneda": (35.548, 139.784, 24),
    "paris-cdg": (49.009, 2.560, 24),
    "frankfurt-airport": (50.038, 8.560, 24),
    "new-york-jfk": (40.642, -73.781, 24),
}
SCENE_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,47}$")
MAX_DIST = 40
MAX_SCENES = 32

REFRESH_SEC = 10.0  # target age of a watched scene
WATCH_SEC = 600.0  # a scene stays polled this long after its last request
MAX_SERVE_AGE = 90.0  # older cache is reported as a failure instead of served
COLD_WAIT_SEC = 6.0
MIN_SPACING = 1.1
FETCH_TIMEOUT = 6
FI_BACKOFF_SEC = 30.0
LOL_DAILY_CAP = 400
LOL_EMPTY_RECHECK_SEC = 120.0
SKEW = 120
UA = "LiveDiorama-relay/1.2 (+https://diorama24.live)"

SOCKET_PATH = os.environ.get("RELAY_SOCKET", "")
SECRET_FILE = os.environ.get("RELAY_SECRET_FILE", "")

ITS_SCENES = {
    # minX, minY, maxX, maxY (lon/lat), same as functions/api/_guard.js itsBbox
    "busan-north-port": ("129.025", "35.090", "129.075", "35.125"),
    "busan-new-port": ("128.780", "35.060", "128.860", "35.110"),
}
ITS_TTL_SEC = 6000.0  # 2 scenes x 86,400 / 6,000 = 28.8 calls/day x 31 = 893/month <= cap
ITS_MAX_SERVE_SEC = 9000.0
ITS_FAIL_BACKOFF_SEC = 600.0
ITS_FETCH_TIMEOUT = 15
ITS_MONTHLY_CAP = 900
_relay_dir = os.path.dirname(SECRET_FILE) if SECRET_FILE else ""
ITS_KEY_FILE = os.environ.get("ITS_KEY_FILE") or (os.path.join(_relay_dir, "its_key") if _relay_dir else "")
ITS_STATE_FILE = os.environ.get("ITS_STATE_FILE") or (os.path.join(_relay_dir, "its_state.json") if _relay_dir else "")
KST = 9 * 3600

_cv = threading.Condition()
# scene -> {"coords": (lat, lon, dist), "last_req": mono, "fetched": mono|0, "body": dict|None,
#           "errors": dict, "lol_checked": mono}
_scenes = {}
_state = {"fi_backoff_until": 0.0, "lol_day": "", "lol_count": 0, "last_upstream": 0.0}
_stats = {"upstream": 0, "served": 0, "cold": 0, "denied": 0, "stale": 0, "started": int(time.time())}


def load_secret():
    with open(SECRET_FILE, "rb") as f:
        s = f.read().strip()
    if len(s) < 32:
        raise SystemExit("relay secret too short")
    return s


SECRET = load_secret() if __name__ == "__main__" or SECRET_FILE else b""


def fetch_json(url, timeout):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read())


def aircraft_of(data):
    if not isinstance(data, dict):
        return None
    ac = data.get("aircraft") if isinstance(data.get("aircraft"), list) else data.get("ac")
    return ac if isinstance(ac, list) else None


def err_tag(exc):
    if isinstance(exc, urllib.error.HTTPError):
        return "http_%d" % exc.code
    if isinstance(exc, urllib.error.URLError) and isinstance(getattr(exc, "reason", None), Exception):
        return type(exc.reason).__name__[:40]
    return type(exc).__name__[:40]


def utc_day():
    return time.strftime("%Y-%m-%d", time.gmtime())


def lol_allowed():
    day = utc_day()
    if _state["lol_day"] != day:
        _state["lol_day"] = day
        _state["lol_count"] = 0
    return _state["lol_count"] < LOL_DAILY_CAP


def call_upstream(tag, url):
    """Spaced upstream call (only the poller thread calls this). Returns (list|None, error|None)."""
    wait = _state["last_upstream"] + MIN_SPACING - time.monotonic()
    if wait > 0:
        time.sleep(wait)
    _state["last_upstream"] = time.monotonic()
    _stats["upstream"] += 1
    if tag == "adsb.lol":
        _state["lol_count"] += 1
    try:
        ac = aircraft_of(fetch_json(url, FETCH_TIMEOUT))
        if ac is None:
            return None, "bad_shape"
        return ac, None
    except Exception as e:  # noqa: BLE001
        return None, err_tag(e)


def refresh(scene, entry):
    lat, lon, dist = entry["coords"]
    urls = {
        "adsb.fi": "https://opendata.adsb.fi/api/v2/lat/%.4f/lon/%.4f/dist/%d" % (lat, lon, dist),
        "adsb.lol": "https://api.adsb.lol/v2/point/%.4f/%.4f/%d" % (lat, lon, dist),
    }
    now = time.monotonic()
    errors = {}
    source, ac = None, None
    fi_off = _state["fi_backoff_until"] > now
    if fi_off:
        errors["adsb.fi"] = "backoff"
    if not fi_off:
        ac, err = call_upstream("adsb.fi", urls["adsb.fi"])
        if err:
            errors["adsb.fi"] = err
            if err == "http_429" or err.startswith("http_5"):
                _state["fi_backoff_until"] = time.monotonic() + FI_BACKOFF_SEC
        else:
            source = "adsb.fi"
    need_lol = ac is None or (
        len(ac) == 0 and time.monotonic() - entry.get("lol_checked", 0.0) >= LOL_EMPTY_RECHECK_SEC
    )
    if need_lol:
        if not lol_allowed():
            errors["adsb.lol"] = "daily_cap"
        else:
            entry["lol_checked"] = time.monotonic()
            ac2, err2 = call_upstream("adsb.lol", urls["adsb.lol"])
            if err2:
                errors["adsb.lol"] = err2
            elif ac is None or len(ac2) > len(ac):
                source, ac = "adsb.lol", ac2
    with _cv:
        entry["errors"] = errors
        if source is not None:
            entry["fetched"] = time.monotonic()
            entry["body"] = {"source": source, "fetchedAt": int(time.time()), "ac": ac}
        entry["attempted"] = time.monotonic()
        _cv.notify_all()


def pick_next(now):
    """Called with _cv held: the watched scene most in need of a refresh, or None."""
    best, best_key = None, None
    for scene, e in _scenes.items():
        if now - e["last_req"] > WATCH_SEC:
            continue
        if now - e.get("attempted", 0.0) < REFRESH_SEC:
            continue
        key = (e["body"] is not None, e.get("attempted", 0.0))
        if best_key is None or key < best_key:
            best, best_key = scene, key
    return best


def poller():
    while True:
        with _cv:
            scene = pick_next(time.monotonic())
            if scene is None:
                _cv.wait(0.5)
                continue
            entry = _scenes[scene]
        try:
            refresh(scene, entry)
        except Exception as e:  # noqa: BLE001
            sys.stderr.write("%s poller error %s %s\n" % (time.strftime("%Y-%m-%dT%H:%M:%S"), scene, err_tag(e)))
            with _cv:
                entry["attempted"] = time.monotonic()


def get_scene(scene, coords):
    """Returns (status, payload_dict)."""
    now = time.monotonic()
    with _cv:
        e = _scenes.get(scene)
        if e is None:
            if len(_scenes) >= MAX_SCENES:
                # drop the scene requested longest ago
                oldest = min(_scenes, key=lambda k: _scenes[k]["last_req"])
                del _scenes[oldest]
            e = {"coords": coords, "last_req": now, "fetched": 0.0, "body": None, "errors": {}}
            _scenes[scene] = e
            _cv.notify_all()
        e["coords"] = coords
        e["last_req"] = now
        if e["body"] is None:
            _stats["cold"] += 1
            deadline = now + COLD_WAIT_SEC
            while e["body"] is None and not e["errors"] and time.monotonic() < deadline:
                _cv.wait(deadline - time.monotonic())
        elif now - e["fetched"] > MAX_SERVE_AGE:
            # Scene went unwatched (> WATCH_SEC) and its cache aged out: the request above woke the
            # poller, so wait for that refresh like a cold start instead of answering 502 "stale"
            # (that left a just-opened airport empty until the next client poll).
            _stats["cold"] += 1
            attempted0 = e.get("attempted", 0.0)
            deadline = now + COLD_WAIT_SEC
            while e.get("attempted", 0.0) == attempted0 and time.monotonic() < deadline:
                _cv.wait(deadline - time.monotonic())
        age = time.monotonic() - e["fetched"] if e["body"] is not None else None
        errors = dict(e["errors"])
        if age is None:
            return (503 if not errors else 502), {"error": "no_data", "errors": errors}
        if age > MAX_SERVE_AGE:
            _stats["stale"] += 1
            return 502, {"error": "stale", "ageSec": int(age), "errors": errors}
        _stats["served"] += 1
        payload = dict(e["body"])
        payload["ageSec"] = round(age, 1)
        payload["errors"] = errors
        return 200, payload


def sig_v1(ts, scene):
    return hmac.new(SECRET, ("%s\n%s" % (ts, scene)).encode(), hashlib.sha256).hexdigest()


def sig_v2(ts, scene, lat, lon, dist):
    msg = "%s\n%s\n%s\n%s\n%s" % (ts, scene, lat, lon, dist)
    return hmac.new(SECRET, msg.encode(), hashlib.sha256).hexdigest()


def fresh_ts(ts):
    try:
        t = int(ts)
    except (TypeError, ValueError):
        return None
    return t if abs(time.time() - t) <= SKEW else None


def parse_coords(lat_s, lon_s, dist_s):
    """Pure: validated (lat, lon, dist) from query strings or None."""
    try:
        lat, lon, dist = float(lat_s), float(lon_s), int(dist_s)
    except (TypeError, ValueError):
        return None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180 and 1 <= dist <= MAX_DIST):
        return None
    return (lat, lon, dist)


def authorize(scene, q, headers):
    """Returns (coords, None) or (None, (status, error))."""
    if not SCENE_RE.match(scene or ""):
        return None, (400, "invalid_scene")
    t = fresh_ts(headers.get("X-Relay-Ts"))
    sig = str(headers.get("X-Relay-Sig") or "")
    if t is None:
        return None, (403, "forbidden")
    if "lat" in q:
        lat_s, lon_s, dist_s = (q.get("lat") or [""])[0], (q.get("lon") or [""])[0], (q.get("dist") or [""])[0]
        coords = parse_coords(lat_s, lon_s, dist_s)
        if coords is None:
            return None, (400, "invalid_coords")
        if not hmac.compare_digest(sig_v2(t, scene, lat_s, lon_s, dist_s), sig):
            return None, (403, "forbidden")
        return coords, None
    if scene not in SCENES:
        return None, (400, "invalid_scene")
    if not hmac.compare_digest(sig_v1(t, scene), sig):
        return None, (403, "forbidden")
    return SCENES[scene], None


# ---------------------------------------------------------------- Korea National ITS


_its_lock = threading.Lock()  # guards _its_budget and the per-scene lock table only
_its_scene_locks = {s: threading.Lock() for s in ITS_SCENES}  # one ITS call per scene at a time
_its = {}  # scene -> {"body": bytes|None, "fetched": wall|0, "fail_until": wall, "error": str}
_its_budget = {"month": "", "count": 0, "day": "", "day_start": 0, "day_count": 0}


def kst_parts(now):
    """Pure: (month 'YYYY-MM', day 'YYYY-MM-DD', days left in the month incl. today) in KST."""
    t = time.gmtime(now + KST)
    days_in_month = calendar.monthrange(t.tm_year, t.tm_mon)[1]
    return "%04d-%02d" % (t.tm_year, t.tm_mon), "%04d-%02d-%02d" % (t.tm_year, t.tm_mon, t.tm_mday), days_in_month - t.tm_mday + 1


def its_roll(budget, now):
    """Pure-ish: roll month/day counters of `budget` (dict) forward to `now`, in place."""
    month, day, _ = kst_parts(now)
    if budget.get("month") != month:
        budget.update(month=month, count=0, day=day, day_start=0, day_count=0)
    elif budget.get("day") != day:
        budget.update(day=day, day_start=int(budget.get("count", 0)), day_count=0)
    return budget


def its_budget_ok(budget, now, cap=ITS_MONTHLY_CAP):
    """Pure: may one more ITS call be spent now? Spreads what is left of the cap over the days left."""
    b = its_roll(dict(budget), now)
    if b["count"] >= cap:
        return False
    _, _, days_left = kst_parts(now)
    today_allow = int(math.ceil(max(0, cap - b["day_start"]) / float(max(1, days_left))))
    return b["day_count"] < today_allow


def its_load_state():
    try:
        with open(ITS_STATE_FILE) as f:
            data = json.load(f)
        if isinstance(data, dict):
            for k in _its_budget:
                if k in data:
                    _its_budget[k] = data[k]
    except (OSError, ValueError):
        pass


def its_save_state():
    if not ITS_STATE_FILE:
        return
    tmp = ITS_STATE_FILE + ".tmp"
    try:
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as f:
            json.dump(_its_budget, f)
        os.replace(tmp, ITS_STATE_FILE)
    except OSError:
        pass


def its_body_error(raw):
    """Pure: None when `raw` (bytes) is an ITS answer with at least one item, else a short tag."""
    try:
        data = json.loads(raw)
    except ValueError:
        return "not_json"
    if not isinstance(data, dict):
        return "bad_shape"
    header = data.get("header") if isinstance(data.get("header"), dict) else {}
    rc = header.get("resultCode")
    if rc is not None and str(rc) != "0":
        return "rc_" + re.sub(r"[^0-9A-Za-z_-]", "", str(rc))[:12]
    body = data.get("body") if isinstance(data.get("body"), dict) else {}
    items = body.get("items")
    if isinstance(items, dict):
        items = items.get("item")
    if not isinstance(items, list) or not items:
        return "parse_empty"
    return None


def its_fetch(scene):
    """One ITS call (caller holds the scene lock; the budget is checked and spent here). Returns (bytes|None, error|None). Never logs key or URL."""
    try:
        with open(ITS_KEY_FILE) as f:
            key = f.read().strip()
    except OSError:
        return None, "no_key"
    if not key:
        return None, "no_key"
    min_x, min_y, max_x, max_y = ITS_SCENES[scene]
    url = (
        "https://openapi.its.go.kr:9443/trafficInfo?apiKey=%s&type=all&minX=%s&maxX=%s&minY=%s&maxY=%s&getType=json"
        % (urllib.parse.quote(key, safe=""), min_x, max_x, min_y, max_y)
    )
    with _its_lock:
        if not its_budget_ok(_its_budget, time.time()):
            return None, "budget"
        its_roll(_its_budget, time.time())
        _its_budget["count"] += 1
        _its_budget["day_count"] += 1
        its_save_state()
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=ITS_FETCH_TIMEOUT) as res:
            raw = res.read()
    except Exception as e:  # noqa: BLE001
        return None, err_tag(e)
    err = its_body_error(raw)
    return (None, err) if err else (raw, None)


def get_its(scene):
    """Returns (status, body_bytes_or_dict, extra_headers)."""
    with _its_scene_locks[scene]:
        now = time.time()
        e = _its.setdefault(scene, {"body": None, "fetched": 0.0, "fail_until": 0.0, "error": ""})
        age = now - e["fetched"] if e["body"] is not None else None
        if age is None or age >= ITS_TTL_SEC:
            if now < e["fail_until"]:
                e_err = e["error"] or "backoff"
            else:
                raw, err = its_fetch(scene)
                sys.stderr.write(
                    "%s its %s %s month=%d\n"
                    % (time.strftime("%Y-%m-%dT%H:%M:%S"), scene, err or "ok", _its_budget["count"])
                )
                if raw is not None:
                    e.update(body=raw, fetched=time.time(), error="", fail_until=0.0)
                    return 200, raw, {"X-ITS-Age": "0"}
                # "budget" is not an ITS failure: no backoff, the pace frees up on its own
                if err != "budget":
                    e.update(error=err, fail_until=time.time() + ITS_FAIL_BACKOFF_SEC)
                e_err = err
            if age is not None and age <= ITS_MAX_SERVE_SEC:
                return 200, e["body"], {"X-ITS-Age": str(int(age)), "X-ITS-Error": e_err}
            return 502, {"error": "its_unavailable", "errors": {"its": e_err}}, {}
        return 200, e["body"], {"X-ITS-Age": str(int(age))}


def authorize_its(scene, headers):
    """Returns None or (status, error)."""
    if scene not in ITS_SCENES:
        return 400, "invalid_scene"
    t = fresh_ts(headers.get("X-Relay-Ts"))
    sig = str(headers.get("X-Relay-Sig") or "")
    if t is None:
        return 403, "forbidden"
    want = hmac.new(SECRET, ("%s\nits\n%s" % (t, scene)).encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(want, sig):
        return 403, "forbidden"
    return None


class Handler(BaseHTTPRequestHandler):
    server_version = "ld-relay"
    sys_version = ""

    def address_string(self):
        return self.headers.get("Cf-Connecting-Ip", "-") if self.headers else "-"

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (time.strftime("%Y-%m-%dT%H:%M:%S"), fmt % args))

    def handle(self):
        try:
            super().handle()
        except (BrokenPipeError, ConnectionResetError):
            pass

    def send(self, code, body, ctype="application/json", extra=None):
        if isinstance(body, dict):
            body = json.dumps(body, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/healthz":
            return self.send(200, b"ok", "text/plain")
        if u.path == "/statz":
            with _cv:
                now = time.monotonic()
                watched = sum(1 for e in _scenes.values() if now - e["last_req"] <= WATCH_SEC)
                body = dict(_stats, scenes=len(_scenes), watched=watched, lolToday=_state["lol_count"])
            with _its_lock:
                its_roll(_its_budget, time.time())
                body.update(itsMonth=_its_budget["count"], itsToday=_its_budget["day_count"])
            return self.send(200, body)
        if u.path == "/v1/its":
            scene = (parse_qs(u.query).get("scene") or [""])[0]
            denied = authorize_its(scene, self.headers)
            if denied:
                _stats["denied"] += 1
                return self.send(denied[0], {"error": denied[1]})
            code, payload, extra = get_its(scene)
            return self.send(code, payload, extra=extra)
        if u.path != "/v1/adsb":
            return self.send(404, {"error": "not_found"})
        q = parse_qs(u.query)
        scene = (q.get("scene") or [""])[0]
        coords, denied = authorize(scene, q, self.headers)
        if denied:
            _stats["denied"] += 1
            return self.send(denied[0], {"error": denied[1]})
        code, payload = get_scene(scene, coords)
        self.send(code, payload)


class UnixHTTPServer(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    daemon_threads = True

    def server_bind(self):
        try:
            os.unlink(self.server_address)
        except FileNotFoundError:
            pass
        super().server_bind()
        os.chmod(self.server_address, 0o600)

    def get_request(self):
        req, _ = super().get_request()
        return req, ("unix", 0)


def main():
    if not SOCKET_PATH:
        raise SystemExit("RELAY_SOCKET is required")
    its_load_state()
    threading.Thread(target=poller, name="poller", daemon=True).start()
    with UnixHTTPServer(SOCKET_PATH, Handler) as srv:
        sys.stderr.write("ld-relay 1.2 listening on unix:%s\n" % SOCKET_PATH)
        srv.serve_forever()


if __name__ == "__main__":
    main()
