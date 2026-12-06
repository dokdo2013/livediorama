# Contributing to LiveDiorama

LiveDiorama v1.2.0 welcomes fixes, documentation, translations, and new global hubs across Maritime, Aviation, Rail, and Transit. Read the [Code of Conduct](./CODE_OF_CONDUCT.md), check existing issues, and use the [issue forms](https://github.com/dokdo2013/livediorama/issues/new/choose) for bugs, features, or hub proposals. Security reports belong in the private channels described in [SECURITY.md](./SECURITY.md).

## Development setup

Use Node.js 22, matching [CI](./.github/workflows/ci.yml). Install dependencies with `npm install`, then start Vite with `npm exec vite -- --host 127.0.0.1`. See the [README](./README.md#quickstart) for local replay and deployed live-data behavior. There is no `dev` script in the current package.

Keep pull requests focused. Describe the user-visible change, relevant issue, and validation results. For visual changes, include screenshots or Storybook evidence across affected themes and locales. Documentation-only changes can mark application checks as not applicable and explain why.

## Architecture and TypeScript

Application code lives in `src/`, not `public/`. Use strict TypeScript and existing contracts; avoid `any`, unchecked casts, and suppressed errors that hide invalid data. Validate upstream input before it enters shared state.

| Area | Responsibility |
| :--- | :--- |
| `src/domains/` | Maritime / Rail / Aviation domain metadata and types |
| `src/types/` | Shared entity, scene, and data contracts |
| `src/core/` | Projection, camera, time, and entity state |
| `src/adapters/` | Live feeds, normalization, recorded samples, failure handling |
| `src/scenes/` | Scene registry, feed composition, application controller |
| `src/renderer/` | Canvas 2D scene rendering, atmosphere, world atlas |
| `src/design-system/` | Semantic tokens, custom icons, components, HUD patterns |
| `src/i18n/` | English and Korean message keys and translations |
| `public/scenes/` | Static scene maps and replay / berth samples |
| `functions/api/` | Fixed-upstream, edge-cached proxies |

Maritime is live today. Rail and Aviation are architectural domains and atlas blueprints until their adapters and scenes are implemented. Keep domain-specific behavior out of the shared core where possible.

## Adding a scene

1. Open a **New scene proposal** with the domain, city, WGS84 bounding box, sources, vertical layers, and sample plan. Check the [roadmap](./ROADMAP.md) for related work.
2. Define the scene manifest and shared types in the existing registry structure. Use a stable, lowercase kebab-case scene ID. Extend `src/domains/` when domain metadata or contracts need to change.
3. Add the scene to `GLOBAL_SCENE_CATALOG` in `src/scenes/registry.ts` so the World Atlas can discover it. Register implemented scenes in `SCENE_MAP` as well so the app can load them, including via `?scene=<scene-id>`. Keep blueprint entries clearly marked as planned; do not expose an unimplemented scene as live.
4. Add map data and a bounded, redistributable recorded sample under `public/scenes/<scene-id>/data/`. Follow the existing `map-osm.json`, `sample-replay.json`, and, where relevant, `sample-berths.json` patterns. Keep fetch / recording tools in `scripts/`. Document capture time, timezone, source, schema, and attribution.
5. Normalize feeds in `src/adapters/`, compose them through the scene feed, and use existing core and renderer contracts. Include stale-data and upstream-failure behavior. Samples must work without contributor API keys or live services.
6. Define vertical layers where needed. A port may need water / quay / bridge layers; Rail may need surface platforms and underground lines; Aviation may need ground / runway / airborne layers. State ordering, visibility controls, altitude or level units, and how entities map to each layer.
7. Add matching English and Korean strings in `src/i18n/en.ts` and `src/i18n/ko.ts`. Cover scene names, source labels, empty states, and errors. Preserve `Record<MessageKey, string>` parity rather than hard-coding UI text.
8. Add focused Vitest coverage for new transformations, registration, or data contracts, and Storybook stories for new UI. Verify scene switching, atlas navigation, replay, and affected themes / locales.
9. Record third-party attribution and reuse conditions in [LICENSE-ASSETS.md](./LICENSE-ASSETS.md) and the scene's visible credits. Submit the PR with sample provenance and validation evidence.

For berth feeds, preserve the distinction between schedule-derived occupancy and measured AIS positions. Explain how duplicate vessels are reconciled and how timestamps, missing departures, or stale schedules are handled. A schedule row is not a verified current vessel location.

## Design system and icons

[DESIGN.md](./DESIGN.md) is the design contract. Reuse semantic Day / Dusk / Night tokens and existing primitives before adding components. Keep readable contrast, visible keyboard focus, and meaningful accessible names.

- Use the shared icon registry in `src/design-system/icons.ts`, currently 51 custom SVG icons.
- Match its `24 × 24` viewBox, `1.5px` stroke, and round caps / joins. Reuse an existing icon when its meaning fits.
- Use zero emojis in product UI, labels, or icon fallbacks. Do not add emoji or platform-dependent Unicode substitutes for controls.
- Hide decorative SVGs from assistive technology; give icon-only controls an accessible label.
- Use tabular `IBM Plex Mono` for telemetry and `word-break: keep-all` for Korean copy.
- Review components in the six-cell Day / Dusk / Night × EN / KO Storybook matrix. Design-spec lint checks the specification; it does not replace visual or accessibility review.

## Open data, samples, and secrets

Public access and zero cost do not automatically permit redistribution. Identify the source operator, source URL, access terms, attribution, refresh limits, and rights for recorded samples. Prefer a small, deterministic sample with no credentials or personal data. Label synthetic fixtures as synthetic if upstream recordings cannot be redistributed.

Keep secrets out of the browser, `VITE_*` variables, static files, logs, screenshots, and fixtures. Use deployment-side secrets only when required by an upstream. Proxies must use fixed approved upstreams, validated bounded parameters, and shared edge caching. Follow [SECURITY.md](./SECURITY.md); do not add an arbitrary URL proxy or restricted radio / ATC feed.

## Checks and CI

Run these in a supported development environment before submitting application changes:

```bash
npm run typecheck
npm test
npm run lint:design
npm run build
npm run build-storybook
```

The [CI & Deploy workflow](./.github/workflows/ci.yml) runs strict TypeScript checks, Vitest, DESIGN.md lint, the production build, and the Storybook build. It also syntax-checks Cloudflare Pages Functions. Pull requests targeting `main` run verification; successful pushes to `main` additionally deploy to Cloudflare Pages. A passing workflow does not replace review of translations, icon semantics, source terms, or visual behavior.

## Contribution licensing

Contributions follow the repository's three-part split: code under [MIT](./LICENSE), original scene visuals and localization copy under [CC BY-SA 4.0](./LICENSE-ASSETS.md), and third-party data under its upstream terms. Include provenance for imported material and retain required notices.
