# Scene fidelity ledger

TinySFO = 10. Scores require image-reading review, not pixel statistics. Pending means not audited, not complete.

| Scene | Status | Real-world evidence | Before / after | Changes | Remaining gaps |
| --- | --- | --- | --- | --- | --- |
| busan-north-port | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| busan-new-port | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| seoul-station | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| seoul-express-bus | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| incheon-airport | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| tokyo-station | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| shinjuku-busta | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| singapore-strait | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| dubai-airport | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| rotterdam-port | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| london-heathrow | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| zurich-hb | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| new-york-gct | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| panama-canal | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| port-of-los-angeles | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| san-francisco-airport | in-progress | [SFO official maps](https://www.flysfo.com/maps), [satellite](https://www.google.com/maps/@37.6155,-122.3895,17z/data=!3m1!1e3), [TinySFO](https://tinysfo.com/) | 4.5 / 6.5 provisional (apron 3 / 6; night 6) | Curved bounded taxiway lead-ins, footprint clipping, subtle hatch instead of red boxes, bounded stand pavement to nearby taxilane | Disconnected concrete patches, terminal/garage geometry, aircraft and bridge overlaps, surface texture, liveries, night review |
| tokyo-haneda | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| paris-cdg | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| frankfurt-airport | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| new-york-jfk | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| hamburg-port | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| sydney-harbour | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| hong-kong-port | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| london-st-pancras | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| singapore-changi | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| shanghai-yangshan | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| istanbul-airport | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| sao-paulo-gru | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |

## SFO apron pass, 2026-12-07

- Before image review: Claude read wide + two close views with TinySFO and satellite reference; 4.5/10 overall and 3/10 markings. Night was captured but not scored in this review.
- Before captures: `/private/tmp/sfo-before-wide.png`, `sfo-before-close1.png`, `sfo-before-close2.png`, `sfo-before-night.png`. Reference and report are local review artifacts, not public assets.
- Paint reference: [FAA AC 150/5340-1M](https://www.faa.gov/documentLibrary/media/Advisory_Circular/150-5340-1M.pdf). Vocabulary only, not surveyed SFO stand placement. No invented cross-stand roads.
- Geometry is planned once at construction and reused by the existing static-layer cache. Workbench typecheck, 62 tests and production build pass. PR CI 47684259550 passed. Image-reading review v2: overall 6.5/10, markings 6/10, night 6/10. This is provisional and below completion threshold. Review noticed possible residual paint on grass at empty stands; their slabs were missing because only occupied stands were paved. Corrected to pave all planned stands, requiring a final preview check.
- Reviewer suspected tower/garage penetration. This is not accepted as a confirmed physical error without checking SFO tower architecture; do not remove a real rooftop tower based on pixels alone.

- v2 review is not a scene completion: floating pad candidates and existing bridge/aircraft overlaps remain. Visual scores are subjective; v1/v2 images were hard to distinguish, so the apparent 5.5→6.5 gain is uncertain. Final all-stands paving review pending.
