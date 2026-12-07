# ADS-B egress relay

The free ADS-B feeds refuse Cloudflare Workers egress (measured 2026-12-07 from a Worker:
opendata.adsb.fi 403, airplanes.live 403, api.adsb.lol 429 once the shared-IP daily quota is used,
and both OpenSky hosts, `opensky-network.org` and `auth.opensky-network.org`, time out). The same
URLs answer in under a second from a home IP. `functions/api/flights.js` therefore calls this relay
when the direct adsb.fi call fails.

- `relay.py`: Python standard library only. Listens on a unix socket, so no TCP port is opened.
- `GET /v1/adsb?scene=<id>&lat=<lat>&lon=<lon>&dist=<nm>` (v2, what the Worker sends): the signature covers
  the scene and the exact coordinate strings, radius <= 40 nm, at most 32 distinct scenes, so a new airport
  scene needs no relay change. `GET /v1/adsb?scene=<id>` (v1) still works for the fixed scene table.
- Auth: `X-Relay-Ts` (unix seconds, within 120 s) and `X-Relay-Sig` = hex HMAC-SHA256(secret, msg) with
  msg = `"<ts>\n<scene>\n<lat>\n<lon>\n<dist>"` (v2) or `"<ts>\n<scene>"` (v1).
- Serving (2026-12-07): requests never wait on upstream. A background poller keeps every scene requested in
  the last 10 minutes fresh (target 10 s), one upstream call per 1.1 s, cold scenes first; a cold scene waits
  at most 6 s, then gets 503 and the Worker retries once. Before this, every request queued behind one lock,
  so 8 airports polled together pushed the last ones past the Worker's 8 s timeout (empty incheon/frankfurt,
  BrokenPipe in the log).
- Upstream: adsb.fi first; adsb.lol when adsb.fi fails (30 s backoff after 429/5xx) and, at most every
  2 minutes per scene, to cross-check an empty adsb.fi answer. adsb.lol is capped at 400 calls per UTC day.
- Responses carry `source`, `ageSec` and per-feed `errors`; the Worker copies them into `sourcesErr`.
- `GET /healthz` returns `ok`; `GET /statz` returns counters only (no coordinates, no secrets).

## Current deployment (Mac mini)

- Code and secret: `~/.local/opt/ld-adsb-relay/` (`relay.py`, `secret` 0600, `relay.sock`, logs).
- launchd: `com.haenu.ld-adsb-relay` (relay) and `com.haenu.ld-adsb-relay-tunnel` (cloudflared).
- Dedicated Cloudflare Tunnel `ld-adsb-relay`, ingress `ld-relay.haenu.com` -> `unix:.../relay.sock`.
- Cloudflare Pages env (production and preview, both `secret_text`: with `wrangler.toml` in the repo, plain-text dashboard vars are dropped from deployments): `RELAY_URL=https://ld-relay.haenu.com`, `RELAY_SECRET` (1Password Engineering, "LiveDiorama ADS-B relay (RELAY_SECRET)").

To update the code: copy `relay.py` into `~/.local/opt/ld-adsb-relay/` and run
`launchctl kickstart -k gui/$(id -u)/com.haenu.ld-adsb-relay`.
