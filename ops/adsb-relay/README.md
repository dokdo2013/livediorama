# ADS-B egress relay

The free ADS-B feeds refuse Cloudflare Workers egress (measured 2026-12-07 from a Worker:
opendata.adsb.fi 403, airplanes.live 403, api.adsb.lol 429 once the shared-IP daily quota is used,
and both OpenSky hosts, `opensky-network.org` and `auth.opensky-network.org`, time out). The same
URLs answer in under a second from a home IP. `functions/api/flights.js` therefore calls this relay
when the direct adsb.fi call fails.

- `relay.py`: Python standard library only. Listens on a unix socket, so no TCP port is opened.
- Serves only the 8 aviation scenes (fixed coordinates), `GET /v1/adsb?scene=<id>`.
- Auth: `X-Relay-Ts` (unix seconds, within 120 s) and `X-Relay-Sig` = hex HMAC-SHA256(secret, `"<ts>\n<scene>"`).
- Upstream: adsb.fi first, then adsb.lol, serialised to at most 1 request per 1.1 s, 10 s cache per scene.
- `GET /healthz` returns `ok` without data.

## Current deployment (Mac mini)

- Code and secret: `~/.local/opt/ld-adsb-relay/` (`relay.py`, `secret` 0600, `relay.sock`, logs).
- launchd: `com.haenu.ld-adsb-relay` (relay) and `com.haenu.ld-adsb-relay-tunnel` (cloudflared).
- Dedicated Cloudflare Tunnel `ld-adsb-relay`, ingress `ld-relay.haenu.com` -> `unix:.../relay.sock`.
- Cloudflare Pages env (production and preview, both `secret_text`: with `wrangler.toml` in the repo, plain-text dashboard vars are dropped from deployments): `RELAY_URL=https://ld-relay.haenu.com`, `RELAY_SECRET` (1Password Engineering, "LiveDiorama ADS-B relay (RELAY_SECRET)").

To update the code: copy `relay.py` into `~/.local/opt/ld-adsb-relay/` and run
`launchctl kickstart -k gui/$(id -u)/com.haenu.ld-adsb-relay`.
