# Roadmap

LiveDiorama grows from two live Busan ports toward a shared atlas of Maritime, Rail, and Aviation dioramas. The current release is **v0.3.0**. Future milestones describe intended scope, not delivery dates or available live feeds.

## v0.1: Busan North Port foundation (completed)

- [x] Busan North Port Canvas 2D diorama with OSM-derived geometry.
- [x] Live Open Waters AIS and RKPK METAR weather.
- [x] Recorded six-hour replay with time controls.
- [x] English / Korean UI and Explore / Monitor surfaces.
- [x] Cloudflare Pages hosting and edge-cached data proxies.

## v0.2: Typed multi-scene design system (completed)

- [x] Strict TypeScript application and Vitest checks.
- [x] Busan New Port scene and scene switching.
- [x] Harbor Chart Instrument specification in DESIGN.md.
- [x] Semantic Day / Dusk / Night themes and custom SVG iconography.
- [x] Storybook with a six-cell Theme × Locale Matrix and CI builds.

## v0.3: Global atlas and hybrid maritime feeds (completed)

- [x] Global World Atlas Explorer at `?view=world` with live ports and planned scene blueprints.
- [x] Maritime / Rail / Aviation domain metadata and types in `src/domains/`.
- [x] Zero-cost official PNIT / PNC / HPNT berth schedules combined with Open Waters AIS for Busan New Port.
- [x] Precision OSM buildings, piers, and bridge geometry for the Busan scenes.
- [x] New Port container basin, berth-aligned mega container ships, animated glowing cranes, and recorded berth samples.
- [x] Expanded Harbor Chart Instrument set of 51 custom SVG icons with zero emojis in the UI.

## v0.4: Rail, Seoul Station (planned)

- [ ] Implement Rail entity contracts, adapters, and rendering beyond atlas blueprints.
- [ ] Model surface railway platforms and underground Metro / AREX / GTX-A layers, with explicit layer ordering and visibility.
- [ ] Evaluate official Seoul train-position and KORAIL / TAGO data for coverage, access terms, and refresh limits.
- [ ] Distinguish real-time observations from timetable-derived movement.
- [ ] Provide a redistributable, key-free sample, EN / KO labels, focused tests, and Storybook coverage.

## v0.5: Aviation, Incheon and SFO (planned)

- [ ] Implement Aviation contracts and airport scenes for Incheon Airport and San Francisco International Airport (SFO).
- [ ] Add ground / runway / airborne layers with clear altitude units and source timestamps.
- [ ] Evaluate permitted aircraft-position and airport feeds alongside METAR weather; document coverage, cost, and reuse rights.
- [ ] Provide key-free recorded or clearly labeled synthetic samples and graceful offline behavior.
- [ ] Keep shared themes, accessibility, EN / KO parity, and atlas navigation consistent across domains.

## Global community ports (ongoing direction)

- [ ] Welcome proposals for ports such as Rotterdam and Singapore, supported by local knowledge and reusable public data.
- [ ] Improve scene onboarding through stable manifests, atlas registration, bounded samples, and visible source attribution.
- [ ] Review each source's access and redistribution terms before adding live feeds or recordings.

Use the [New scene proposal form](https://github.com/dokdo2013/livediorama/issues/new/choose) to suggest a location. Include a domain, city and bounding box, source URLs and terms, vertical layers, and a sample-data plan. See [CONTRIBUTING.md](./CONTRIBUTING.md) for implementation expectations and [CHANGELOG.md](./CHANGELOG.md) for delivered changes.
