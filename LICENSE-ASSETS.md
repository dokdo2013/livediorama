# Assets & Data Licensing

LiveDiorama separates licensing into three clear layers so contributors and downstream users know exact terms:

1. **Source Code (`public/**/*.js`, `functions/**/*.js`, `scripts/**/*.py`, `tests/**/*`)**
   - Licensed under the **MIT License** (see [LICENSE](./LICENSE)).

2. **Original Visual Assets & Localization Copy (`public/favicon.svg`, `public/og-preview.svg`, `public/i18n/*`, custom illustrations)**
   - Licensed under **Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)**.

3. **Third-Party Open Data (Not owned by LiveDiorama; subject to upstream terms)**
   - **Map Geometry (`public/scenes/*/data/map-osm.json`):** Derived from [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, licensed under the **Open Database License (ODbL 1.0)**.
   - **Real-Time & Sample Vessel Data (`sample-replay.json`, `/api/ais`, `/api/track`):** Provided by [Open Waters AIS](https://openwaters.io/ais/) and [AISHub](https://www.aishub.net). Personal and non-commercial open-source use is permitted under Open Waters' published limits with attribution; commercial deployments require an Open Waters commercial plan or qualifying receiver contribution. **Not for navigation.**
   - **Weather (`METAR RKPK`):** Public domain meteorological observations via NOAA / Aviation Weather Center (`aviationweather.gov`).
