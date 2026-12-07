---
version: alpha
name: LiveDiorama Cartographic Diorama Instrument
description: Warm illustrated global miniature diorama canvas paired with a crisp, quiet cartographic instrument HUD across Day, Dusk, and Night themes.
colors:
  primary: "#0B6E87"
  secondary: "#4A5866"
  tertiary: "#0F7A4F"
  neutral: "#FBF8F1"
  surface-sunken: "#F0EBE0"
  border-subtle: "#C9BFAE"
  border-strong: "#8C8270"
  ink-primary: "#1B2633"
  ink-tertiary: "#5F6B78"
  accent-on: "#FFFFFF"
  accent-soft: "#DCEEF2"
  status-live: "#0F7A4F"
  status-live-soft: "#DDF3E8"
  status-replay: "#9A5A06"
  status-replay-soft: "#FBEBD3"
  status-danger: "#B4352B"
typography:
  headline:
    fontFamily: IBM Plex Sans
    fontSize: 1.25rem
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.02em"
  title:
    fontFamily: IBM Plex Sans
    fontSize: 0.9375rem
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: IBM Plex Sans
    fontSize: 0.8125rem
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: IBM Plex Sans
    fontSize: 0.75rem
    fontWeight: 400
    lineHeight: 1.45
  label-sm:
    fontFamily: IBM Plex Sans
    fontSize: 0.6875rem
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0.04em"
  stat:
    fontFamily: IBM Plex Mono
    fontSize: 1.25rem
    fontWeight: 500
    lineHeight: 1.2
rounded:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  full: 999px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
components:
  hud-panel:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.accent-on}"
    rounded: "{rounded.sm}"
    padding: "{spacing.sm}"
  button-subtle:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.sm}"
    padding: "{spacing.sm}"
  badge-live:
    backgroundColor: "{colors.status-live-soft}"
    textColor: "{colors.status-live}"
    rounded: "{rounded.full}"
    padding: "{spacing.xs}"
  badge-replay:
    backgroundColor: "{colors.status-replay-soft}"
    textColor: "{colors.status-replay}"
    rounded: "{rounded.full}"
    padding: "{spacing.xs}"
  chip-accent:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.primary}"
    rounded: "{rounded.xs}"
    padding: "{spacing.xs}"
  border-focus:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.secondary}"
    rounded: "{rounded.sm}"
    padding: "{spacing.xs}"
  danger-notice:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.status-danger}"
    rounded: "{rounded.sm}"
    padding: "{spacing.sm}"
  muted-caption:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.ink-tertiary}"
    rounded: "{rounded.xs}"
    padding: "{spacing.xs}"
---

## Overview

**Cartographic Diorama Instrument**: The diorama canvas is the hero (~90% of the viewport) with warm hand-crafted miniature colors across maritime ports, international airports, rail stations, and transit terminals, while the surrounding HUD behaves like a precision cartographic instrument panel: quiet, legible, and strictly functional.

Two primary surfaces are supported:
- **Explore** (default): Interactive pan/zoom/rotate/tilt, entity inspection across 24 global hubs, domain filtering, multi-level station views, and live/timelapse transport.
- **Monitor** (TV Mode): Lean-back display with oversized tabular clock, active scene title, compact live ticker, and auto-hiding controls.

## Colors

All semantic tokens are verified for WCAG AA contrast across Day, Dusk, and Night themes (`[data-theme="day|dusk|night"]`).

| Semantic Token | Day | Dusk | Night | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `surface.panel` | `#FBF8F1` | `#27232E` | `#0E1826` | Primary HUD panel background |
| `surface.sunken` | `#F0EBE0` | `#332D3B` | `#16233A` | Inset stat boxes, inputs, log rows |
| `border.subtle` | `#C9BFAE` | `#5A5062` | `#34496A` | Hairline dividers |
| `border.strong` | `#8C8270` | `#8A7E92` | `#5B7396` | Interactive control outlines (>=3:1) |
| `text.primary` | `#1B2633` | `#F6EDE3` | `#E6EFF8` | Headlines, vessel names, primary values |
| `text.secondary` | `#4A5866` | `#D3C6B9` | `#A9BDD1` | Secondary labels and metadata |
| `text.tertiary` | `#5F6B78` | `#B0A396` | `#8A9FB5` | Timestamps and subdued captions |
| `accent` | `#0B6E87` | `#7CCDE0` | `#5CC8F0` | Active selection and focus ring |
| `accent.on` | `#FFFFFF` | `#0F2229` | `#06202C` | Foreground on accent fills (>=5.8:1 in all themes) |
| `status.live` | `#0F7A4F` | `#6EDBA6` | `#4ADE9B` | Live AIS connection indicator |
| `status.replay` | `#9A5A06` | `#F4BD62` | `#F5B94A` | 6-hour timelapse replay indicator |
| `status.danger` | `#B4352B` | `#FF9B85` | `#FF8A7A` | Upstream disconnection or error |

## Typography

- **English UI & Headings:** `IBM Plex Sans` (400, 500, 600)
- **Korean UI:** `IBM Plex Sans KR` (400, 500, 600) with `word-break: keep-all`, `letter-spacing: 0`
- **Numeric & Telemetry:** `IBM Plex Mono` (400, 500) with `font-variant-numeric: tabular-nums` for clocks, vessel speeds, coordinates, MMSI, and counts.

## Layout

4pt spacing grid (`4 / 8 / 12 / 16 / 24 / 32px`). Desktop outer safe margin is `16px`, mobile `12px`. Interactive controls enforce a minimum height of `32px` on desktop (`40px` on coarse pointers).

## Elevation & Depth

- **Level 0:** Map canvas & haloed labels (no box shadow).
- **Level 1 (`z-index: 10`):** ScenePanel, ControlDock, TimeBar (soft shadow + subtle `8px` backdrop blur).
- **Level 2 (`z-index: 20`):** VesselCard, popovers, dropdown menus.
- **Level 3 (`z-index: 30`):** Modals (Collection, About) with `rgba(8, 18, 28, 0.48)` scrim.

## Shapes

- `4px` (`xs`): Flag codes and micro chips
- `8px` (`sm`): Buttons, segmented controls, log items
- `12px` (`md`): Floating HUD panels
- `16px` (`lg`): Modal dialogs
- `999px` (`full`): Reserved strictly for StatusBadge and Scrubber thumb

## Components

- **Custom SVG Iconography (`src/design-system/icons.ts`):** Unified `24x24` viewBox, `1.5px` stroke, round caps/joins, zero emojis anywhere in the UI.
- **Primitives:** `Button`, `IconButton`, `SegmentedControl`, `StatusBadge`, `CountChip`, `StatItem`, `DataRow`, `Scrubber`.
- **HUD Patterns:** `SceneSwitcher` (24 global hubs with Maritime / Rail / Bus / Aviation domain filter), `ScenePanel`, `ControlDock`, `TimeBar` (live/replay mode, play/pause, graduated 6h scrubber with local-timezone readout, speed selector), `VesselCard`, `EntityInspectorCard` (optional source badge under the subtitle), `ProvenanceList` (scene panel: one `StatusBadge` plus one line per drawn layer), `MonitorOverlay`, `WorldAtlasPanel`.
- **Data provenance (`docs/data-provenance.md`):** every drawn entity is Live (`badge-live`), Timetable (official) or Recorded (not live) (`badge-replay`), or Simulated (no live feed) (`stale`). Live and simulated entities of one layer are never shown together, and simulated entities carry no invented identifiers.
- **Modals:** `CollectionModal`, `AboutModal`.
- **Scene tokens (`src/design-system/scene-tokens.ts`):** everything drawn inside the canvas follows three tiers. (1) `SCENE_LIGHTS` and `SCENE_LIGHT_RULES` define every emitted light (headlight, taillight, cabin, street lamp, obstruction, navigation port/starboard/white, strobe, landing) and how lamps behave (switch-on darkness, lamp sizes in meters, beam reach). (2) `sceneOverlay()` resolves canvas-drawn UI (callouts, station level tabs, toasts) from the same theme tokens as the DOM HUD. (3) Paint that describes the real world (operator liveries, region packs in `src/regions`, model material slots in `tools/models`) is data and stays with its data.
- **Scene lighting (`src/renderer/diorama/lights.ts`):** one model for all vehicles. Lamps are additive glows at real positions on the model; headlight and landing beams are cones on the ground plane. Order is always beam, vehicle, lamps.
- **Traffic demand (`src/core/traffic-demand.ts`):** simulated road traffic follows a daily curve for the scene's local time (weekday peaks, small-hours trough, flatter freight curve, bus service hours) declared per region pack.

## Do's and Don'ts

- **Do** use custom stroke-1.5 SVG icons with `aria-hidden="true"` (decorative) or explicit `aria-label` (icon-only buttons).
- **Do** render every telemetry number in `IBM Plex Mono` with `tabular-nums`.
- **Do** apply `word-break: keep-all` for Korean text to prevent mid-word breaks.
- **Don't** use emojis (`🚢`, `📺`, `⏸`, `▶`, `⌖`) as UI chrome.
- **Do** take light colors from `SCENE_LIGHTS` and canvas UI colors from `sceneOverlay()`; do not hard-code new light or overlay colors in renderers.
- **Don't** put white text on light cyan Night/Dusk accents (`#5CC8F0`); always pair with `accent.on` (`#06202C` / `#0F2229`).
- **Don't** add decorative gradients, glowing CTA buttons, or marketing fluff subtitles inside the HUD.
