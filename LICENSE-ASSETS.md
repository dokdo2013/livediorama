# Assets and data licensing

LiveDiorama uses three separate licensing layers. A code license does not replace an asset license or an upstream data provider's terms.

## 1. Source code: MIT

Application and design-system implementation code in `src/`, edge functions in `functions/`, tooling in `scripts/`, tests in `tests/`, and Storybook implementation in `stories/` are licensed under [MIT](./LICENSE). This includes the custom SVG icon implementation in `src/design-system/icons.ts`. Retain the copyright and permission notice when reusing code.

## 2. Original visuals and localization copy: CC BY-SA 4.0

Original scene illustrations, original visual assets such as `public/favicon.svg` and `public/og-preview.svg`, and localization copy in `src/i18n/` are licensed under [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/).

Credit **LiveDiorama contributors**, link to [this repository](https://github.com/dokdo2013/livediorama) and the license, indicate modifications, and distribute adaptations under the same license. This applies to the original visual and copy content, while implementation code remains MIT. Third-party map and feed content visible in screenshots retains its upstream terms; screenshots do not relicense it.

Suggested credit for original visuals:

> Original visuals by LiveDiorama contributors, CC BY-SA 4.0. Source: https://github.com/dokdo2013/livediorama. Changes: describe any modifications.

## 3. Third-party data: upstream terms

| Source | Use in LiveDiorama | Attribution and conditions |
| :--- | :--- | :--- |
| [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | Compiled scene maps (`public/scenes/*/data/map-osm.json`) and OSM-derived atlas geometry | © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Preserve attribution and applicable database obligations. |
| [Open Waters AIS](https://openwaters.io/ais/) / [AISHub](https://www.aishub.net) | Live vessel positions, track data, and recorded AIS samples | Personal and non-commercial open-source use is subject to Open Waters' published limits and attribution requirements. Commercial use requires the applicable commercial plan or qualifying receiver contribution. Not for navigation. Check current provider terms before deployment or redistribution. |
| PNIT / PNC / HPNT official terminal schedules | Busan New Port berth occupancy and recorded berth samples | Credit the respective terminal operator. Public, zero-cost access does not establish an unrestricted reuse license. Respect source access limits and verify permission for any sample capture or redistribution. Schedule-derived positions are assigned berths, not AIS fixes. |
| [Copernicus DEM GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) (AWS Open Data `s3://copernicus-dem-30m`) | Baked terrain relief overlays (`public/scenes/*/data/terrain.webp`, `scripts/bake_terrain.py`) | Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. Free use with this attribution under the Copernicus DEM licence. |
| [ESA WorldCover 10 m 2021 v200](https://esa-worldcover.org/) (AWS Open Data `s3://esa-worldcover`) | Tree, shrub and crop cover in the baked terrain overlays (`public/scenes/*/data/terrain.webp`) | © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). |
| [NOAA / Aviation Weather Center](https://aviationweather.gov/) | METAR observations, including RKPK | Public-domain meteorological observations; retain source attribution and observation timestamps. |

Before adding or refreshing a dataset, document the exact source URL, operator, retrieval time, applicable terms, required attribution, refresh limits, and whether samples may be redistributed. Preserve any source-specific notices. If recording rights are unclear, use a clearly labeled synthetic fixture with documented provenance instead of assuming permission.

Planned Rail and Aviation feeds are not covered by existing maritime permissions. Each new provider needs its own attribution and reuse review before data or recordings are included.
