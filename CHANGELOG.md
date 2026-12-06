# Changelog

Notable changes to LiveDiorama are recorded here. Entries summarize the repository's v0.1, v0.2, and v0.3 implementation milestones; dates and release tags are omitted where no published release metadata is established.

## v0.3.0

### Added

- Global World Atlas Explorer at `?view=world`, with live maritime pins and Rail / Aviation blueprints.
- Maritime / Rail / Aviation domain metadata and shared types in `src/domains/`.
- Official PNIT, PNC, and HPNT berth-schedule feeds for Busan New Port, combined with Open Waters AIS at zero terminal-feed access cost.
- Recorded berth samples for exploring schedule-derived occupancy without API keys.
- Additional custom SVG icons, bringing the Harbor Chart Instrument set to 51.

### Changed

- Refined OSM geometry for buildings, piers, bridges, and the Busan New Port container basin.
- Improved berth-aligned mega container ship placement and animated glowing cranes.
- Connected scene discovery, domain metadata, and atlas navigation.

### Fixed

- Removed an unused HUD theme field to satisfy TypeScript checks.

## v0.2.0

### Added

- Busan New Port and multi-scene switching.
- Harbor Chart Instrument design system, DESIGN.md, semantic Day / Dusk / Night tokens, and 45 custom SVG icons with zero emojis in the UI.
- Storybook components, HUD patterns, modals, and the six-cell Theme × Locale Matrix.
- Strict TypeScript, Vitest, design-spec lint, and application / Storybook builds in CI.

### Changed

- Migrated browser application code from `public/` JavaScript to typed modules in `src/`.
- Kept compiled maps and recorded replay data under `public/scenes/`.
- Improved default framing for New Port terminals and the Gadeokdo approach channel during the v0.2 development milestone.

## v0.1.0

### Added

- Initial Busan North Port 2D diorama, OSM-derived harbor geometry, and scaled vessel rendering.
- Open Waters AIS vessel traffic and NOAA / Aviation Weather Center RKPK METAR observations.
- Recorded six-hour replay, playback speeds, and KST time controls.
- English / Korean localization, Explore controls, and Monitor / TV mode.
- Cloudflare Pages deployment and edge-cached AIS, track, and weather proxies.
- MIT source licensing and separate CC BY-SA 4.0 original asset / copy licensing, with upstream data attribution.

See the [roadmap](./ROADMAP.md) for planned Rail, Aviation, and community port work.
