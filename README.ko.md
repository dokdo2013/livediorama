# LiveDiorama (라이브 디오라마)

> **실시간 오픈 데이터로 살아 움직이는 2D 미니어처 웹 디오라마**  
> [English README](./README.md) · 라이브 데모: [diorama24.live](https://diorama24.live) · 디자인 시스템 스토리북: [diorama24.live/storybook/](https://diorama24.live/storybook/)

**LiveDiorama**는 실제 항만·철도·도시 교통 오픈 데이터를 2D 미니어처 모형과 정돈된 **"Harbor Chart Instrument"** 계기판 HUD로 그려내는 TypeScript 기반 오픈소스 프로젝트입니다.

## 씬(Scene) 라인업

| 씬 | 상태 | 실시간 데이터 | 특징 |
| :--- | :--- | :--- | :--- |
| **부산항 북항** (`busan-north-port`) | **라이브** | Open Waters AIS (AISHub) · 김해공항(`RKPK`) METAR | 실제 선박 크기·선종 반영, 부산항대교 야간 LED, 6시간 타임랩스 리플레이 |
| **부산항 신항** (`busan-new-port`) | **라이브** | Open Waters AIS (AISHub) · 김해공항(`RKPK`) METAR | 북·서·남 컨테이너터미널, 가덕수도 진입항로, 300m급 대형 컨테이너선 실항적 |
| **서울역 플랫폼** (`seoul-station`) | 예정 | 서울시 `realtimePosition` · 코레일/TAGO | 지상 KTX 14개 승강장 + 지하 1·4호선·공항철도·GTX-A 레이어 |

## 주요 특징

- **TypeScript (`strict: true`) & 멀티 씬 전환:** 좌측 상단 씬 스위처(또는 `?scene=busan-new-port`)로 부산항 북항과 부산항 신항을 즉시 전환할 수 있습니다.
- **통합 디자인 시스템 (`DESIGN.md` + 스토리북):** 주간·노을·야간 3개 테마의 WCAG AA/AAA 대비 검증 토큰, 이모지 없는 커스텀 SVG 아이콘 45종, 6칸 테마×언어 시각 검증 매트릭스가 포함된 [Storybook](https://diorama24.live/storybook/)을 함께 배포합니다.
- **실시간(Live) & 6시간 타임랩스 리플레이:** 눈금 스크러버와 KST 재생 시각 표시, `60x / 180x / 360x` 배속 전환을 지원합니다.
- **Explore / Monitor(TV 모드) 서피스:** 자유 탐색 모드와 대형 시계·1줄 티커·자동 숨김 컨트롤을 갖춘 거치형 TV 모드를 제공합니다.
- **다국어(i18n) 지원:** 영어 기본(`en`), 한국어(`ko`, `?lang=ko`) 전환 및 `word-break: keep-all` 줄바꿈 규칙 적용.

## 라이선스 및 출처 (3분리)

- **소스 코드:** MIT License ([LICENSE](./LICENSE))
- **씬 시각 리소스·문구:** CC BY-SA 4.0 ([LICENSE-ASSETS.md](./LICENSE-ASSETS.md))
- **외부 오픈 데이터:**
  - 지도: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL)
  - 선박 AIS: [Open Waters AIS](https://openwaters.io/ais/) · [AISHub](https://www.aishub.net) (비상업·개인 오픈소스 용도, 항해용 사용 금지)
  - 기상: NOAA / Aviation Weather Center METAR (`RKPK`)
