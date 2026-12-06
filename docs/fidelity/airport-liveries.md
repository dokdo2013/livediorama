# Airport-specific airline liveries

## Scope and allocation

2026-12-07. Read `/private/tmp/ldaud/results/SUMMARY.md` and the six implemented airports' `*-review.md` livery findings. Changi/Istanbul/GRU are blueprint scenes, not rendered airport fixtures.

- HND: JAL / ANA, replacing the ICN set.
- JFK: Delta / JetBlue / American, replacing the SFO set.
- CDG: Air France, replacing the BA-heavy generic Europe set.
- FRA: Lufthansa current white crane and classic yellow crane variants.
- DXB: Emirates UAE-flag fin, replacing generic Middle East colours.
- LHR: British Airways stylised Union-flag fin.
- ICN: Korean Air sky blue with simplified navy Taegeuk (2025 identity), Asiana saekdong ribbons.
- SFO: United, Delta, American, Korean Air, ANA.

These are deliberately small **stylised airport identity palettes**, not airline market shares, terminal occupancy statistics, an exhaustive fleet inventory, or actual parked aircraft observations. Equal deterministic seed intervals are a design choice, not measured traffic. DXB/CDG/LHR use the home carrier everywhere; this fixes wrong hub identity but is not a realistic terminal-by-terminal fleet distribution. No invented percentages from the review recommendations were adopted. Ground ADS-B/live aircraft retain their callsign/name-derived airline identity instead of inheriting the airport palette.

## Rendering

`src/renderer/diorama/airline-liveries.ts` is shared by static stands and the live renderer. Existing LDM aircraft models expose `tail` and `tailAccent` physical material surfaces. The baker derives each fin's X/Z bounds from those vertices and passes fin-local coordinates to a GLSL ES fragment pattern. Patterns are attached to the 3D surface, depth-tested and baked at the existing 72 heading buckets with camera pitch, scale, day/night and pattern id in the sprite identity. Both physical sides show the identity, without a camera-facing sticker. Airframe geometry, dimensions, sprite scale and fleet type selection are unchanged. Non-aircraft models have no pattern and retain the original material shading.

Patterns: navy Taegeuk lobes, Asiana red/yellow/blue ribbons, Emirates green/white/black flag with red leading band, BA flowing diagonal red/white ribbons, JAL red circular crane cue, ANA cyan stripe/white lettering cue, AF diagonal tricolour, LH crane/ring cue in white or legacy yellow, Delta red widget, JetBlue mosaic, American red/white bars and blue field, United globe grid.

All emblems are **geometric approximations**, not exact airline logos, typography, licensed decal assets, or photographic textures. JAL/LH cranes and ANA lettering are intentionally reduced cues. JetBlue uses one stylised mosaic, not registration-specific tail art. Korean Air's old red/blue Taegeuk fleet is not mixed in. Metallic paint, fuselage wordmarks, Emirates belly lettering, exact 2023 flag ripples and registration-specific special liveries are not reproduced. Canvas fallback uses simpler bounded bands/emblems, not the full GLSL pattern.

## Research evidence and limits

Browsed directly with ego on 2026-12-07. No airline photos are redistributed.

- Emirates official 2023 announcement: https://www.emirates.com/media-centre/emirates-unveils-new-signature-livery-for-its-fleet/ . Read article text and official photo link. It explicitly says the UAE flag on the tailfin is retained and made more dynamic/flowing with a 3D effect. This establishes why a solid-red tail is wrong.
- Emirates official aircraft photo linked by that page: https://content.presspage.com/uploads/2431/ba35aa09-5a9a-4bdd-8232-b8646c9b4da8/1920_dsc07500-retouched-v1.jpg . Used as a reference only, not an included texture.
- Lufthansa official anniversary announcement: https://newsroom.lufthansagroup.com/en/lufthansa-special-livery-to-mark-centennial-anniversary/ . The inspected 2025 page describes a special blue-fuselage/white-crane aircraft. This special full-body scheme is **not** treated as the fleet-wide standard. Older guessed 2018 press URLs returned 404 and are not evidence for exact standard-livery colours.
- Air France official fleet history: https://corporate.airfrance.com/en/fleet . Read 'A legendary fleet'; the initial Cloudflare check subsequently completed. This is fleet/history context, not an exact paint specification.
- JAL official history redirects to https://www.jal.com/en-jp/about/jal_history/ . Official brand page https://www.jal.com/en/philosophy-vision/brand/baton/ loaded. These provide official brand context, not verified vector logo geometry.
- BA official media library: https://mediacentre.britishairways.com/image/categories loaded. Search results additionally described Chatham Dockyard as a stylised Union flag; exact art is not copied.
- Korean Air search results for the 2025 corporate identity described the simplified dark-blue Taegeuk, rather than the old red/blue mark. The guessed English official announcement URL returned 404. Official Korean newsroom search https://news.koreanair.com/?s=새로운+CI loaded but surfaced newer unrelated stories. Thus the navy Taegeuk is an explicitly approximate representation, not a verified official colour-code reproduction.
- ANA guessed fleet URLs returned 404. ANA, Asiana and US-carrier colour/pattern choices are stylised visual cues and audit-driven corrections, not claimed official brand-guide samples. Exact official logo verification remains a limitation.

## Validation

- Workbench `npm install --ignore-scripts --no-package-lock` (repository has no npm lockfile), `npm run typecheck`, `npm test`, `npm run build`.
- 16 test files / 168 tests, including 24 new airport/callsign/material-slot tests.
- `python3 scripts/check-aircraft-shaders.py`: glslangValidator compile/link of the actual vertex/fragment sources. An initial precision mismatch in shared uniforms was detected and fixed; varying precision is explicit on both stages.
- Tests cover all eight airport fixtures, deterministic palette membership, all 12 live airline prefixes, current KE/LH and legacy LH colours, ANA-name false-positive regression, and tail material surfaces on all eight existing aircraft meshes.
- No server was started. Browser GPU screenshots of the modified scene were not obtained (ego accepts HTTP(S), not local file URLs, and port 3090 belongs to the harness). Runtime screenshot/visual QA and PR CI remain integration responsibilities; tsc/Vite alone do not verify GLSL, hence the separate shader validator.
- Dependency install reports existing 6 audit findings (4 moderate, 2 critical); dependency versions were not changed in this task.
