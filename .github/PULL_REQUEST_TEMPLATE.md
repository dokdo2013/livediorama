## What changes

Describe the problem, the resulting behavior, and why this change helps. Link related issues.

## Validation

List checks performed and their results. For visual changes, attach screenshots or Storybook evidence for affected themes and locales. Explain any unchecked or not-applicable item; documentation-only changes do not require local application builds.

- [ ] Strict TypeScript passes (`npm run typecheck`); new data follows existing typed contracts.
- [ ] Vitest passes (`npm test`); behavior or data-contract changes have focused coverage.
- [ ] DESIGN.md lint passes (`npm run lint:design`); components follow semantic tokens and accessibility rules.
- [ ] Production and Storybook builds pass (`npm run build`, `npm run build-storybook`).
- [ ] UI uses custom SVG icons and zero emojis; icon-only controls have accessible names.
- [ ] EN / KO i18n keys and copy are in parity; affected Day / Dusk / Night combinations were reviewed.
- [ ] Open-data sources, licenses, attribution, access limits, and sample redistribution rights are documented.
- [ ] New scenes are in `GLOBAL_SCENE_CATALOG` and, when implemented, `SCENE_MAP`; planned scenes are labeled as blueprints.
- [ ] No secrets or personal information appear in client code, fixtures, logs, or screenshots; proxy changes follow SECURITY.md.

## Data, rollout, or follow-up notes

If relevant, describe sample provenance, upstream dependencies, stale-data behavior, and remaining limitations.
