# LiveDiorama (라이브 디오라마)

[![CI](https://img.shields.io/github/actions/workflow/status/dokdo2013/livediorama/ci.yml?branch=main&label=CI)](https://github.com/dokdo2013/livediorama/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live_Demo-diorama24.live-0B6E87)](https://diorama24.live)
[![Storybook](https://img.shields.io/badge/Storybook-Design_System-FF4785)](https://diorama24.live/storybook/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)](https://www.typescriptlang.org/)
[![Code: MIT](https://img.shields.io/badge/Code-MIT-0F7A4F)](./LICENSE)
[![Assets: CC BY-SA 4.0](https://img.shields.io/badge/Assets-CC_BY--SA_4.0-9A5A06)](./LICENSE-ASSETS.md)

**실제 장소와 실시간 데이터로 만드는 미니어처 세계.** LiveDiorama는 전 세계 주요 **공항(8) · 항만(9) · 철도역(5) · 버스터미널(2)** 총 24개 글로벌 허브의 움직임을 실제 치수 3D 미니어처 모델, 현지 태양광 조명, 실시간 기상과 함께 살아 움직이는 디오라마로 그려냅니다.

[English](./README.md) · [세계 지도 탐색](https://diorama24.live/?view=world) · [기여 안내](./CONTRIBUTING.md) · [로드맵](./ROADMAP.md) · [변경 기록](./CHANGELOG.md)

## 현재 운영 중인 24개 글로벌 라이브 허브

### 항공 (국제공항 8곳)
| 허브 | 코드 | 특징 및 실시간 데이터 |
| :--- | :--- | :--- |
| [인천국제공항](https://diorama24.live/?scene=incheon-airport) | `RKSI · ICN` | 4개 평행 활주로, T1·탑승동·T2 주기장, 실시간 ADS-B + FlightAware 노선·게이트, RKSI METAR |
| [샌프란시스코 국제공항](https://diorama24.live/?scene=san-francisco-airport) | `KSFO · SFO` | 28L/28R · 01L/01R 교차 활주로, 실시간 ADS-B + FlightAware, KSFO METAR |
| [런던 히드로 공항](https://diorama24.live/?scene=london-heathrow) | `EGLL · LHR` | 09/27 평행 활주로, 2~5터미널, 실시간 ADS-B + FlightAware, EGLL METAR |
| [두바이 국제공항](https://diorama24.live/?scene=dubai-airport) | `OMDB · DXB` | 12/30 평행 활주로, A380 콩코스, 실시간 ADS-B + FlightAware, OMDB METAR |
| [도쿄 하네다 공항](https://diorama24.live/?scene=tokyo-haneda) | `RJTT · HND` | 도쿄만 A~D 4활주로, 실시간 ADS-B + FlightAware, RJTT METAR |
| [파리 샤를 드골 공항](https://diorama24.live/?scene=paris-cdg) | `LFPG · CDG` | 08/09 이중 평행 활주로, T1·T2 터미널, 실시간 ADS-B + FlightAware, LFPG METAR |
| [프랑크푸르트 공항](https://diorama24.live/?scene=frankfurt-airport) | `EDDF · FRA` | 07/25 평행 + 18 서측 활주로, 실시간 ADS-B + FlightAware, EDDF METAR |
| [뉴욕 JFK 공항](https://diorama24.live/?scene=new-york-jfk) | `KJFK · JFK` | 자메이카만 13/31 · 04/22 활주로, 중앙 터미널 구역, 실시간 ADS-B + FlightAware, KJFK METAR |

### 해운 (항만·해협 9곳)
| 허브 | 코드 | 특징 및 실시간 데이터 |
| :--- | :--- | :--- |
| [부산항 북항](https://diorama24.live/?scene=busan-north-port) | `KRPUS · N` | 부산항대교·부두 정밀 지형, Open Waters AIS, 국가교통정보센터 ITS 도로소통, Open-Meteo 실시간 파고 |
| [부산항 신항](https://diorama24.live/?scene=busan-new-port) | `KRPUS · W` | 공식 PNIT·PNC·HPNT·BNCT 선석표, 국가 ITS 도로소통, 실시간 파고. 이 해역은 공개 AIS 수신이 드물어 0~7척만 잡히며 그대로 표시(녹화 선박으로 채우지 않음) |
| [로테르담항](https://diorama24.live/?scene=rotterdam-port) | `NLRTM` | 니우에 마스 수로·에라스무스 다리·발하번, Open Waters AIS, TomTom 도로소통 |
| [싱가포르 해협 · PSA](https://diorama24.live/?scene=singapore-strait) | `SGSIN` | 파시르판장·케펠·브라니 터미널, TSS 항로, Open Waters AIS, 실시간 파고 |
| [LA / 롱비치항](https://diorama24.live/?scene=port-of-los-angeles) | `USLAX` | 산페드로만·피어 400·롱비치 미들 하버, Open Waters AIS, TomTom 도로소통 |
| [파나마 운하 (미라플로레스)](https://diorama24.live/?scene=panama-canal) | `PAPTY` | 미라플로레스·코콜리 갑문, 태평양 진입로, Open Waters AIS, 실시간 파고. 도로 차량은 시뮬레이션 표기(파나마를 덮는 실시간 도로 피드 없음) |
| [함부르크항](https://diorama24.live/?scene=hamburg-port) | `DEHAM` | 엘베강 항로·부르하르트카이·하펜시티, Open Waters AIS, TomTom 도로소통 |
| [시드니 하버](https://diorama24.live/?scene=sydney-harbour) | `AUSYD` | 서큘러 키·오페라하우스, TfNSW 실시간 시드니 페리 GTFS-RT + AIS, TomTom 도로소통 |
| [홍콩 빅토리아 하버](https://diorama24.live/?scene=hong-kong-port) | `HKHKG` | 빅토리아 하버·콰이칭 컨테이너 터미널, Open Waters AIS, TomTom 도로소통 |

### 철도 · 고속버스 (도시 환승 허브 7곳)
| 허브 | 코드 | 특징 및 실시간 데이터 |
| :--- | :--- | :--- |
| [서울역](https://diorama24.live/?scene=seoul-station) | `KRSEL · RAIL` | 다층 역사 단면(지상 KTX · 지하 1/4호선 · 공항철도 · GTX-A), 서울 실시간 지하철 + TOPIS 도로소통 |
| [도쿄역](https://diorama24.live/?scene=tokyo-station) | `JPTYO · RAIL` | 마루노우치·야에스 신칸센 승강장, 도쿄역 정류장 경유 도에이 버스 실시간 대수와 오테마치·니혼바시 도에이 지하철 실시간 열차(ODPT), 국토교통성 JARTIC 교통량. JR·마루노우치선 열차는 공개 위치 데이터가 없어 시뮬레이션 표기 |
| [취리히 중앙역](https://diorama24.live/?scene=zurich-hb) | `CHZRH · RAIL` | 26선 글라이스펠트 분기선로 + 지하역, 스위스 SBB 공식 실시간 출발보드 + TomTom 도로소통 |
| [뉴욕 그랜드센트럴](https://diorama24.live/?scene=new-york-gct) | `USNYC · RAIL` | 파크 애비뉴 터널·복층 승강장, MTA 지하철·메트로노스 공식 GTFS-RT + TomTom 도로소통 |
| [런던 세인트 판크라스 · 킹스크로스](https://diorama24.live/?scene=london-st-pancras) | `GBLON · RAIL` | 유로스타 HS1 · 이스트코스트 분기선, TfL 실시간 열차 + TfL 실시간 도로소통 |
| [서울 고속버스터미널](https://diorama24.live/?scene=seoul-express-bus) | `KRSEL · BUS` | 경부·센트럴시티(호남) 승하차 홈·다층 단면, TAGO 도착예측 + 시간표, 서울 TOPIS 도로소통 |
| [바스타 신주쿠](https://diorama24.live/?scene=shinjuku-busta) | `JPTYO · BUS` | 신주쿠 남측 4층 고속버스 덱 · 고슈카이도 진입 램프, ODPT 도에이 버스 실시간 + GTFS-JP 시간표, JARTIC 교통량 |

## 주요 기능

- **글로벌 월드 아틀라스 (`?view=world`):** 전 세계 24개 라이브 허브를 권역·도메인(항만·공항·철도·버스)별로 한눈에 탐색합니다.
- **실제 치수 3D 미니어처 모델 & 15개 지역 팩:** Blender로 제작한 39종 `.ldm` 모델(항공기·선박·열차·버스·트럭·승용차)을 카메라 각도에 맞춰 WebGL 스프라이트로 렌더링하며, 건물 가림 처리·실제 태양 그림자·국가별 차량/도로 도장을 반영합니다.
- **다층 역사 단면 보기:** 서울역·고속버스터미널 등 복층 허브에서 `L` 키(`[`, `]`)로 지하층을 꺼내 볼 수 있습니다.
- **현지 시각·조명·실시간 기상:** 각 허브의 실제 현지 시간대에 따라 주간·노을·야간 조명이 자동 전환되며, NOAA METAR와 Open-Meteo 15분 초국지 기상(비·눈·안개·운량) 및 항만 실시간 파고를 반영합니다.
- **Cartographic Diorama Instrument (`DESIGN.md`):** 주간·노을·야간 WCAG 검증 토큰, 이모지 없는 24x24 커스텀 SVG 아이콘 세트, [Storybook](https://diorama24.live/storybook/) 문서를 제공합니다.
- **Explore와 TV 모드:** 확대·이동·회전(`Shift+드래그` 또는 두 손가락), 모든 도메인의 관측 도감·상세 카드 조회, TV형 대형 모니터 화면을 지원합니다.
- **영어와 한국어 (`?lang=ko`):** 24개 전 허브에 걸쳐 strict TypeScript로 한·영 키 일치를 검증합니다.

## 빠른 시작

CI와 같은 Node.js 22 환경을 준비하세요. 저장소에 포함된 지형·샘플 데이터는 API 키 없이 로컬에서 바로 탐색할 수 있습니다.

```bash
git clone https://github.com/dokdo2013/livediorama.git
cd livediorama
npm install
npm exec vite -- --host 127.0.0.1
```

Vite가 출력하는 로컬 주소를 열고 `/?view=world`, `/?scene=incheon-airport`, `/?scene=zurich-hb`, `/?lang=ko`를 체험해 보세요. 실시간 `/api/*` 경로는 배포 환경의 Cloudflare Pages Functions(`https://diorama24.live`)에서 제공됩니다.

기여 전 검사와 프로덕션 빌드:

```bash
npm run typecheck
npm test
npm run lint:design
npm run build
npm run build-storybook
```

앱은 `dist/`, Storybook은 `dist/storybook/`에 빌드됩니다.

## 아키텍처

```text
DESIGN.md              Cartographic Diorama Instrument 디자인 명세
src/
  domains/             Maritime / Rail / Transit / Aviation 메타데이터와 타입
  regions/             15개 지역별 차량·도로·지붕 로컬라이제이션 팩
  types/               공통 TypeScript 계약
  core/                좌표 투영, 틸트 하우스 카메라, 시간대, 엔티티 스토어, 교통 수요
  adapters/            뷰포트 API 클라이언트, AIS, ADS-B, FlightAware, 실시간 철도·도로·기상
  scenes/              24개 허브 레지스트리, 이벤트 피드, TV 디렉터, 앱 컨트롤러
  renderer/            Canvas 2D 항만·도시·공항 레이어, WebGL .ldm 스프라이트, 대기, 월드 아틀라스
  design-system/       토큰, SVG 아이콘, 기본 컴포넌트, HUD 패턴, 멀티 도메인 모달
  i18n/                영어·한국어 메시지 카탈로그
public/
  models/              39종 실제 치수 3D .ldm 모델
  scenes/              24개 글로벌 허브 OSM 지도 및 샘플 데이터
  data/                월드 아틀라스 지도 형상
functions/
  _middleware.js       뷰포트 전용 HMAC 세션 쿠키 + HTMLRewriter 토큰 주입
  api/                 보안 장벽·엣지 캐시 프록시 (ais, flights, rail, traffic, weather, berths, track)
tools/models/          public/models/*.ldm 생성용 Blender Python 스크립트
scripts/               데이터 주도 통합 OSM 컴파일러 (airport, maritime, urban)
stories/               Storybook 컴포넌트와 테마×언어 매트릭스
tests/                 Vitest 코어·UI 계약·모델·데이터 스키마 검사
```

## 기여와 커뮤니티

[기여 안내](./CONTRIBUTING.md)를 읽고 [이슈 양식](https://github.com/dokdo2013/livediorama/issues/new/choose)으로 새 허브를 제안해 주세요. [행동 강령](./CODE_OF_CONDUCT.md)을 지켜 주시고, 보안 취약점은 [SECURITY.md](./SECURITY.md)에 따라 비공개로 제보해 주세요.

## 라이선스와 출처

세 가지 이용 조건을 구분합니다. 자세한 범위는 [LICENSE-ASSETS.md](./LICENSE-ASSETS.md)에 정리되어 있습니다.

1. **소스 코드: [MIT](./LICENSE).** 코드를 재사용할 때 저작권과 허가 고지를 유지하세요.
2. **직접 제작한 씬 시각 리소스와 번역 문구: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).** LiveDiorama 기여자를 표시하고 라이선스 링크와 변경 사항을 밝히며, 수정 저작물에 같은 라이선스를 적용하세요.
3. **외부 데이터: 각 제공처 조건 적용.** 지도 형상은 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL)입니다.

### 실시간 데이터 출처

API 키는 Cloudflare Pages 환경 변수에서만 읽습니다. 키가 없으면 해당 피드는 정직하게 폴백하며(`live: false` 또는 `route: null`), 데이터를 지어내지 않습니다. 모든 `/api/*`는 동일 출처·HMAC 쿠키·씬 허용 목록 장벽 뒤에서만 동작합니다.

- **항공기 위치:** [adsb.fi](https://adsb.fi), [adsb.lol](https://adsb.lol), [airplanes.live](https://airplanes.live)(15초). 이 피드들이 Cloudflare Workers에서 오는 요청을 막기 때문에, 상시 서버의 HMAC 서명 중계(`ops/adsb-relay/relay.py`, `RELAY_URL` / `RELAY_SECRET`)가 8개 공항 씬에 한해 `adsb.fi`를 1초 1회 이하, 10초 캐시로 받아 옵니다.
- **항공편 출도착 공항:** 커뮤니티 노선 DB [VRS standing data](https://github.com/vradarserver/standing-data)(CC0)를 [adsb.lol](https://github.com/adsblol/vrs-standing-data)이 콜사인별 파일로 내보낸 것. 운항 스케줄이 아니어서(편명 재사용) 항공기의 실시간 위치·진행 방향·상승/하강이 구간 하나와 맞을 때만 쓰고, 카드에 커뮤니티 노선 DB라고 표시합니다. 콜사인별 12시간 캐시($0).
- **항공편 게이트·시각·상태:** [FlightAware AeroAPI](https://www.flightaware.com/commercial/aeroapi/)(`FLIGHTAWARE_API_KEY`). 맞는 편이 있으면 커뮤니티 노선 대신 이 노선을 씁니다. 공항 보드와 콜사인별 조회를 각각 2시간 캐시하고, 개별 조회는 한 번 갱신에 최대 3건, 하루 최대 180건이며 커뮤니티 노선이 없는 콜사인부터 조회합니다. 월 최악 비용은 $89.90으로 Standard 최소 요금 $100 안입니다(계산식은 `functions/api/_flightaware.js`). Data courtesy of FlightAware.
- **해상 AIS · 선석 · 페리:** [Open Waters AIS](https://openwaters.io/ais/)·[AISHub](https://www.aishub.net), 부산신항 공식 선석표(PNIT·PNC·HPNT·BNCT), [Transport for NSW Open Data](https://opendata.transport.nsw.gov.au) 시드니 페리 GTFS-RT 차량 위치(`TFNSW_API_KEY`, CC BY 4.0)를 AIS와 병합합니다.
- **도로 소통:** [TomTom Traffic Flow](https://developer.tomtom.com/traffic-api)(`TOMTOM_API_KEY`)를 쓰고, 씬 중심점이 도로가 아니면 인근 간선도로 지점을 대신 조회합니다. 서울역과 고속터미널은 [서울 열린데이터광장](https://data.seoul.go.kr) 실시간 도로소통(TOPIS 링크 속도, `SEOUL_OPENAPI_KEY`)을 씁니다. 부산 두 씬과 서울 대체 경로는 [국가교통정보센터](https://www.its.go.kr/opendata/) 교통소통정보(`ITS_API_KEY`)를 씁니다. 런던은 [TfL](https://tfl.gov.uk) Road API를 씁니다. 도쿄역과 신주쿠는 일본 국토교통성 [교통량 API](https://www.jartic-open-traffic.org/)(키 불필요, JARTIC 운영, 실제보다 약 20분 늦음)의 차량 대수를 씁니다. 같은 관측점의 그 시간대 평소 교통량과 비교해 도로 차량 밀도만 반영하고 속도는 시뮬레이션으로 둡니다. 交通量API（国土交通省）機能による交通量(参考値)を加工して作成。このサービスは、交通量API機能を使用していますが、サービスの内容は国土交通省によって保証されたものではありません。
- **철도:** SBB / `transport.opendata.ch`, TfL 실시간 도착, MTA GTFS-RT(지하철·메트로노스), 서울 열린데이터광장 실시간 지하철 도착(`SEOUL_API_KEY`), ODPT 도쿄(`ODPT_API_KEY`).
- **기상 · 해양 파고:** [NOAA / Aviation Weather Center](https://aviationweather.gov/) METAR 및 [Open-Meteo](https://open-meteo.com/) 15분 초국지 기상·실시간 해양 파고·해수온도.

LiveDiorama는 시각화 도구이며 항해·항공·철도 운항용이 아닙니다. 시간표·접안 스케줄이나 기록 샘플을 현재 실측 위치로 해석하지 마세요.
