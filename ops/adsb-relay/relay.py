#!/usr/bin/env python3
"""LiveDiorama ADS-B egress relay.

Cloudflare Pages Functions cannot reach the free ADS-B feeds any more (measured 2026-12-07 from a
Worker: opendata.adsb.fi 403, airplanes.live 403, api.adsb.lol 429 after the shared-IP daily quota,
OpenSky api + auth hosts time out). This tiny relay runs on an always-on home host whose egress IP
the feeds accept, and is published through a dedicated Cloudflare Tunnel (unix socket origin, no
TCP port is opened locally).

Hardening:
  * Only the 8 aviation scenes below are served (fixed lat/lon/radius, no caller-supplied coords).
  * Every request must carry X-Relay-Ts (unix seconds, +-120 s) and
    X-Relay-Sig = hex(HMAC-SHA256(secret, f"{ts}\\n{scene}")).
  * Upstream calls are serialised through one lock with >= 1.1 s spacing (adsb.fi asks for <= 1 req/s)
    and each scene is cached for 10 s, so the worst case is 8 upstream calls per 10 s.

Run: RELAY_SOCKET=/path/relay.sock RELAY_SECRET_FILE=/path/secret python3 -I relay.py
"""
import hashlib
import hmac
import json
import os
import socketserver
import sys
import threading
import time
import urllib.error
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
CACHE_TTL = 10.0
MIN_SPACING = 1.1
SKEW = 120
UA = "LiveDiorama-relay/1.0 (+https://diorama24.live)"

SOCKET_PATH = os.environ.get("RELAY_SOCKET", "")
SECRET_FILE = os.environ.get("RELAY_SECRET_FILE", "")

_lock = threading.Lock()
_last_upstream = 0.0
_cache = {}  # scene -> (expires_at, payload_bytes)
_stats = {"upstream": 0, "hits": 0, "denied": 0, "errors": 0, "started": int(time.time())}


def load_secret():
    with open(SECRET_FILE, "rb") as f:
        s = f.read().strip()
    if len(s) < 32:
        raise SystemExit("relay secret too short")
    return s


SECRET = load_secret()


def fetch_json(url, timeout):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read())


def upstream(scene):
    """Called with _lock held. Returns (source, aircraft_list, errors)."""
    global _last_upstream
    lat, lon, dist = SCENES[scene]
    candidates = [
        ("adsb.fi", f"https://opendata.adsb.fi/api/v2/lat/{lat:.4f}/lon/{lon:.4f}/dist/{dist}"),
        ("adsb.lol", f"https://api.adsb.lol/v2/point/{lat:.4f}/{lon:.4f}/{dist}"),
    ]
    errors = {}
    for tag, url in candidates:
        wait = _last_upstream + MIN_SPACING - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        _last_upstream = time.monotonic()
        _stats["upstream"] += 1
        try:
            data = fetch_json(url, 6)
            ac = data.get("aircraft") if isinstance(data.get("aircraft"), list) else data.get("ac")
            if isinstance(ac, list):
                return tag, ac, errors
            errors[tag] = "bad_shape"
        except urllib.error.HTTPError as e:
            errors[tag] = f"http_{e.code}"
        except Exception as e:  # noqa: BLE001
            errors[tag] = type(e).__name__[:40]
    return None, [], errors


def get_scene(scene):
    now = time.monotonic()
    hit = _cache.get(scene)
    if hit and hit[0] > now:
        _stats["hits"] += 1
        return 200, hit[1]
    with _lock:
        now = time.monotonic()
        hit = _cache.get(scene)
        if hit and hit[0] > now:
            _stats["hits"] += 1
            return 200, hit[1]
        source, ac, errors = upstream(scene)
        body = json.dumps(
            {"source": source, "fetchedAt": int(time.time()), "errors": errors, "ac": ac},
            separators=(",", ":"),
        ).encode()
        if source is None:
            _stats["errors"] += 1
            # cache failures briefly so a dead upstream is not hammered
            _cache[scene] = (time.monotonic() + 5, body)
            return 502, body
        _cache[scene] = (time.monotonic() + CACHE_TTL, body)
        return 200, body


def valid_sig(ts, scene, sig):
    try:
        t = int(ts)
    except (TypeError, ValueError):
        return False
    if abs(time.time() - t) > SKEW:
        return False
    want = hmac.new(SECRET, f"{t}\n{scene}".encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(want, str(sig or ""))


class Handler(BaseHTTPRequestHandler):
    server_version = "ld-relay"
    sys_version = ""

    def address_string(self):
        return self.headers.get("Cf-Connecting-Ip", "-") if self.headers else "-"

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (time.strftime("%Y-%m-%dT%H:%M:%S"), fmt % args))

    def send(self, code, body, ctype="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/healthz":
            return self.send(200, b"ok", "text/plain")
        if u.path != "/v1/adsb":
            return self.send(404, b'{"error":"not_found"}')
        scene = (parse_qs(u.query).get("scene") or [""])[0]
        if scene not in SCENES:
            _stats["denied"] += 1
            return self.send(400, b'{"error":"invalid_scene"}')
        if not valid_sig(self.headers.get("X-Relay-Ts"), scene, self.headers.get("X-Relay-Sig")):
            _stats["denied"] += 1
            return self.send(403, b'{"error":"forbidden"}')
        code, body = get_scene(scene)
        self.send(code, body)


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
    with UnixHTTPServer(SOCKET_PATH, Handler) as srv:
        sys.stderr.write(f"ld-relay listening on unix:{SOCKET_PATH}\n")
        srv.serve_forever()


if __name__ == "__main__":
    main()
