## Busan Harbor Bridge pylon - kept versions

| version | file | size | tris | what changed |
|---|---|---|---|---|
| v1 | `landmark-busan-harbor-bridge-pylon-upper__v1.ldm` | 3,868 B | 240 | inverted-Y concrete A-frame, cut at the deck; no cable anchor housings |
| v2 | `landmark-busan-harbor-bridge-pylon-upper__v2.ldm` | 42,748 B | 1,404 | first attempt at the stay anchor housings (six bevelled boxes on two faces) - rejected: over the 20 KB model budget |
| v3 | `landmark-busan-harbor-bridge-pylon-upper.ldm` | 5,668 B | 168 | five thin anchor bands instead: the stay fans now land on the shaft, inside the budget |

The lower piece (`-lower.ldm`, sea to deck) is unchanged; its v1 is kept beside these.

Source: tools/models/busan_bridge.py. Real pylon about 190 m, main span 540 m
(ko/ja/zh Wikipedia, OSM way 496277561).

Why v1 is worth keeping: the whole point of the fidelity pass is comparing what a scene looked like
before a change. `.ldm` files are build outputs, so a re-bake overwrites them - which is how earlier
"before" states were lost. `tools/models/keep_model_version.py` copies the current file to
`public/models/history/<name>__v<N>.ldm` before each re-bake and records the hash and commit in
`INDEX.md`.
