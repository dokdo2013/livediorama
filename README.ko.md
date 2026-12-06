# LiveDiorama (라이브 디오라마)

[![CI](https://img.shields.io/github/actions/workflow/status/dokdo2013/livediorama/ci.yml?branch=main&label=CI)](https://github.com/dokdo2013/livediorama/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live_Demo-diorama24.live-0B6E87)](https://diorama24.live)
[![Storybook](https://img.shields.io/badge/Storybook-Design_System-FF4785)](https://diorama24.live/storybook/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)](https://www.typescriptlang.org/)
[![Code: MIT](https://img.shields.io/badge/Code-MIT-0F7A4F)](./LICENSE)
[![Assets: CC BY-SA 4.0](https://img.shields.io/badge/Assets-CC_BY--SA_4.0-9A5A06)](./LICENSE-ASSETS.md)

**실제 장소와 실시간 오픈 데이터로 만드는 미니어처 세계.** LiveDiorama v0.3.0은 항만의 움직임을 2D 디오라마로 그립니다. 글로벌 아틀라스에서 현재 운영 중인 항만과 앞으로 추가할 철도·항공 씬을 함께 살펴볼 수 있습니다.

[English](./README.md) · [세계 탐색](https://diorama24.live/?view=world) · [기여 안내](./CONTRIBUTING.md) · [로드맵](./ROADMAP.md) · [변경 기록](./CHANGELOG.md)

## 화면 미리 보기

![영어 주간 테마의 부산항 북항. 건물, 부두, 부산항대교의 정밀 지도 형상](./docs/screenshots/busan-north-port-day.png)

**부산항 북항, EN / Day.** OpenStreetMap 기반 건물·부두·교량 형상 위에 실제 항만의 선박 움직임을 표시합니다.

![한국어 야간 테마의 부산항 신항. 직사각형 항만 수역과 대형 컨테이너선, 빛나는 크레인](./docs/screenshots/busan-new-port-night.png)

**부산항 신항, KO / Night.** 직사각형 컨테이너 항만 수역, 빛나는 크레인 애니메이션, PNIT·PNC·HPNT 스케줄에서 확인한 접안 대형 컨테이너선 11척을 담았습니다. 선박 수는 데이터 갱신에 따라 달라집니다.

![실시간 해양 씬 핀과 철도·항공 계획 씬을 표시하는 글로벌 월드 아틀라스](./docs/screenshots/world-atlas.png)

**Global World Atlas Explorer.** 운영 중인 해양 씬과 서울역·인천공항 등 Rail / Aviation 계획 씬을 함께 보여 줍니다. [`?view=world`](https://diorama24.live/?view=world)로 열 수 있습니다.

![Harbor Chart Instrument 디자인 시스템의 테마와 언어 조합 6칸을 보여 주는 Storybook](./docs/screenshots/storybook-design-system.png)

**Storybook의 Harbor Chart Instrument.** Day / Dusk / Night × EN / KO 6칸 매트릭스로 테마와 언어별 화면을 비교합니다.

## 현재 제공하는 씬

| 씬 | 도메인 | 상태 | 데이터와 특징 |
| :--- | :--- | :--- | :--- |
| [부산항 북항](https://diorama24.live/?scene=busan-north-port) | Maritime | 운영 중 | Open Waters AIS, RKPK METAR, 정밀 OSM 지도, 부산항대교 |
| [부산항 신항](https://diorama24.live/?scene=busan-new-port) | Maritime | 운영 중 | 무료 공식 PNIT / PNC / HPNT 접안 스케줄과 Open Waters AIS 결합, 컨테이너터미널, RKPK METAR |
| 서울역 | Rail | 계획 | v0.4의 지상·지하 철도 레이어 |
| 인천공항 / 샌프란시스코(SFO) | Aviation | 계획 | v0.5의 공항 씬 |

계획 씬에는 아직 실시간 교통 데이터가 연결되어 있지 않습니다. 범위는 [로드맵](./ROADMAP.md)에서 확인할 수 있습니다.

## 주요 기능

- **Global World Atlas:** `?view=world`에서 씬 위치를 탐색하고 운영 중인 항만과 Rail / Aviation 계획 씬을 구분합니다.
- **부산의 두 항만:** 북항의 정밀 해안선과 신항의 컨테이너 항만에 실시간 AIS·기상을 표시합니다. 신항은 공식 터미널 접안 스케줄과 AIS를 결합해 접안 예정·점유 정보와 이동 선박을 함께 보여 줍니다. 스케줄 기반 위치는 배정된 선석이며 AIS로 측정한 좌표가 아닙니다.
- **멀티 도메인 구조:** `src/domains/`에 Maritime / Rail / Aviation 메타데이터와 타입을 정의합니다. 좌표 투영·카메라·시간·씬 기반 구조를 공유하며, 현재 실시간 렌더링은 해양 씬을 중심으로 제공합니다.
- **Harbor Chart Instrument:** [DESIGN.md](./DESIGN.md), Day / Dusk / Night 의미 기반 토큰, 커스텀 SVG 아이콘 51종을 사용하며 UI에 이모지를 쓰지 않습니다. [Storybook](https://diorama24.live/storybook/)에서 기본 컴포넌트·HUD 패턴·모달·테마×언어 매트릭스를 확인할 수 있습니다.
- **실시간과 리플레이:** 실제 AIS를 기록한 6시간 리플레이, `60x / 180x / 360x` 배속, 눈금 스크러버, KST 시각 표시를 제공합니다.
- **Explore와 Monitor:** 선박을 확대·이동·조회하거나 큰 시계·티커·자동 숨김 컨트롤이 있는 TV형 모니터 화면을 사용할 수 있습니다.
- **영어와 한국어:** 기본 언어는 영어입니다. UI 또는 `?lang=ko`로 전환하며 strict TypeScript로 메시지 키 일치를 검사합니다.

## 빠른 시작

개발 환경에 CI와 같은 Node.js 22를 준비하세요. 저장소에 포함된 기록 샘플을 탐색할 때는 API 키가 필요하지 않습니다.

```bash
git clone https://github.com/dokdo2013/livediorama.git
cd livediorama
npm install
npm exec vite -- --host 127.0.0.1
```

Vite가 출력하는 로컬 주소를 여세요. `/?view=world`, `/?scene=busan-new-port`, `/?lang=ko`를 사용할 수 있습니다. 기록 데이터는 리플레이로 확인하세요. 실시간 `/api/*` 경로는 배포 환경의 Cloudflare Pages Functions가 제공하며 Vite만으로 실행되지 않습니다. [배포된 데모](https://diorama24.live)에는 이 엣지 경로가 포함되어 있습니다.

기여 전 검사와 프로덕션 빌드:

```bash
npm run typecheck
npm test
npm run lint:design
npm run build
npm run build-storybook
```

앱은 `dist/`, Storybook은 `dist/storybook/`에 빌드됩니다. 씬 등록·데이터 샘플·리뷰 기준은 [CONTRIBUTING.md](./CONTRIBUTING.md)를 참고하세요.

## 아키텍처

어댑터가 실시간 피드와 기록 샘플을 공통 형식으로 변환합니다. 코어는 좌표·카메라·시간·엔티티를 관리하고, 씬 설정이 이를 Canvas 2D 렌더러와 다국어 HUD에 연결합니다.

```text
DESIGN.md              Harbor Chart Instrument 디자인 명세
src/
  domains/             Maritime / Rail / Aviation 메타데이터와 타입
  types/               공통 TypeScript 계약
  core/                좌표 투영, 카메라, 시간, 엔티티 상태
  adapters/            AIS, 터미널 접안 스케줄, METAR, 리플레이
  scenes/              레지스트리, 씬 매니페스트, 항만 피드, 컨트롤러
  renderer/            Canvas 2D 지도, 선박, 대기 효과, 월드 아틀라스
  design-system/       토큰, SVG 아이콘 51종, 기본 컴포넌트, 패턴, 모달
  i18n/                영어·한국어 메시지
public/scenes/         가공한 OSM 지도와 씬별 기록 샘플
public/data/           월드 아틀라스 지도 형상
functions/api/         Cloudflare Pages 엣지 캐시 데이터 프록시
stories/               Storybook 컴포넌트와 테마×언어 매트릭스
tests/                 Vitest 코어·UI 계약·데이터 스키마 검사
scripts/               지도 가공과 샘플 기록 도구
```

## 기여와 커뮤니티

[기여 안내](./CONTRIBUTING.md)를 읽고 [이슈 양식](https://github.com/dokdo2013/livediorama/issues/new/choose)으로 새 씬을 제안해 주세요. [행동 강령](./CODE_OF_CONDUCT.md)을 지켜 주시고, 보안 취약점은 [SECURITY.md](./SECURITY.md)에 따라 비공개로 제보해 주세요.

## 라이선스와 출처

세 가지 이용 조건을 구분합니다. 적용 범위와 기여 시 확인할 사항은 [LICENSE-ASSETS.md](./LICENSE-ASSETS.md)에 정리되어 있습니다.

1. **소스 코드: [MIT](./LICENSE).** 코드를 재사용할 때 저작권과 허가 고지를 유지하세요.
2. **직접 제작한 씬 시각 리소스와 번역 문구: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).** LiveDiorama 기여자를 표시하고 라이선스 링크와 변경 사항을 밝히며, 수정 저작물에 같은 라이선스를 적용하세요. 외부 데이터에는 원출처의 조건이 적용됩니다.
3. **외부 데이터: 각 제공처 조건 적용.** 지도 형상은 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL입니다. AIS와 기록 AIS 데이터는 [Open Waters](https://openwaters.io/ais/)·[AISHub](https://www.aishub.net)를 출처로 표시하며 사용량 제한과 상업 이용 조건을 따릅니다. 공식 접안 스케줄의 출처는 PNIT·PNC·HPNT이며, 무료 조회가 무제한 재배포 허가를 뜻하지는 않습니다. 기상 관측은 [NOAA / Aviation Weather Center](https://aviationweather.gov/) METAR(RKPK 포함)를 사용합니다.

### 실시간 데이터 출처

API 키는 Cloudflare Pages 환경 변수에서만 읽습니다. 키가 없으면 해당 피드는 정직하게 폴백하며(`live: false` 또는 `route: null`), 데이터를 지어내지 않습니다. 모든 `/api/*`는 동일 출처·HMAC 쿠키·씬 허용 목록 장벽 뒤에서만 동작합니다.

- **항공기 위치:** [adsb.fi](https://adsb.fi), [adsb.lol](https://adsb.lol), [airplanes.live](https://airplanes.live)(15초). 이 피드들이 Cloudflare Workers에서 오는 요청을 막기 때문에, 상시 서버의 HMAC 서명 중계(`ops/adsb-relay/relay.py`, `RELAY_URL` / `RELAY_SECRET`)가 8개 공항 씬에 한해 adsb.fi를 1초 1회 이하, 10초 캐시로 받아 옵니다.
- **항공편 노선·게이트·시각:** [FlightAware AeroAPI](https://www.flightaware.com/commercial/aeroapi/)(`FLIGHTAWARE_API_KEY`). 공항 보드와 콜사인별 조회를 각각 2시간 캐시하고, 개별 조회는 한 번 갱신에 최대 3건, 하루 최대 190건입니다. 월 최악 비용은 $88.97로 Standard 최소 요금 $100 안입니다(계산식은 `functions/api/_flightaware.js`). Data courtesy of FlightAware.
- **도로 소통:** [TomTom Traffic Flow](https://developer.tomtom.com/traffic-api)(`TOMTOM_API_KEY`)를 쓰고, 씬 중심점이 도로가 아니면 인근 간선도로 지점을 대신 조회합니다. 한국·일본·파나마는 TomTom 소통 커버리지가 없습니다. 서울역과 고속터미널은 [서울 열린데이터광장](https://data.seoul.go.kr) 실시간 도로소통(TOPIS 링크 속도, `SEOUL_OPENAPI_KEY`)을 씁니다. 부산 두 씬과 서울 대체 경로는 [국가교통정보센터](https://www.its.go.kr/opendata/) 교통소통정보(`ITS_API_KEY`)를 씁니다. 런던은 [TfL](https://tfl.gov.uk) Road API를 씁니다. 일본은 시간대 기반 폴백을 유지합니다.
- **시드니 하버 페리:** [Transport for NSW Open Data](https://opendata.transport.nsw.gov.au) Sydney Ferries GTFS-RT 차량 위치(`TFNSW_API_KEY`, CC BY 4.0)를 AIS와 병합합니다. AIS와 겹치는 선박은 제거하며, MMSI를 만들어 넣지 않습니다.
- **철도:** SBB / transport.opendata.ch, TfL, MTA GTFS-RT, 서울 열린데이터광장 실시간 지하철 도착(`SEOUL_API_KEY`), ODPT 도쿄(`ODPT_API_KEY`).

LiveDiorama는 시각화 도구이며 항해용이 아닙니다. 접안 스케줄이나 기록 샘플을 현재 실측 위치로 해석하지 마세요.
