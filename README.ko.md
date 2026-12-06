# LiveDiorama (라이브 디오라마)

> **실시간 오픈 데이터로 살아 움직이는 2D 미니어처 웹 디오라마**  
> [English README](./README.md) · 라이브 데모: [diorama24.live](https://diorama24.live)

**LiveDiorama**는 실제 항만·철도·도시 교통 오픈 데이터를 브라우저 위 아기자기한 2D 미니어처 모형으로 그려내는 오픈소스 프로젝트입니다. [Tiny SFO](https://tinysfo.com/)에서 영감을 받아, 빌드 도구 없이 가볍게 실행하고 누구나 자기 도시의 항구·기차역 씬을 추가할 수 있도록 설계했습니다.

## 씬(Scene) 라인업

| 씬 | 상태 | 실시간 데이터 | 특징 |
| :--- | :--- | :--- | :--- |
| **부산항 북항** (`busan-north-port`) | **1탄 라이브** | Open Waters AIS (AISHub) · 김해공항(`RKPK`) METAR | 실제 선박 크기·선종 반영, 부산항대교 야간 조명, 6시간 타임랩스 리플레이, TV 모드, 영문/국문 전환 |
| **서울역 플랫폼** (`seoul-station`) | 2탄 예정 | 서울시 `realtimePosition` · 코레일/TAGO | 지상 KTX 14개 승강장 + 지하 1·4호선·공항철도·GTX-A 레이어 |

## 주요 기능

- **실시간(Live) & 6시간 타임랩스 리플레이:** 실제 선박은 움직임이 느리기 때문에, 실시간(1x) 관측과 함께 실제 6시간 항적 기반 타임랩스(`60x / 180x / 360x`) 및 타임라인 스크러빙을 지원합니다.
- **API 키 없는 로컬 실행 & 장애 폴백:** 실제 부산항 북항 선박 35척(6시간 실항적 포함)을 녹화한 `sample-replay.json`이 내장되어 있어, API 키 없이도 즉시 실행되며 외부 피드 장애 시 자동으로 리플레이 모드로 전환됩니다.
- **다국어(i18n) 지원:** 영어 기본(`en`), 우측 상단 토글 또는 `?lang=ko`로 한국어 전환.
- **TV 모드 & 선박 도감:** 움직이는 선박을 카메라가 자동 추적하고, 관측된 선박·선종·국적을 도감에 기록합니다.
- **주간 / 노을 / 야간 분위기:** KST 실제 태양 고도에 맞춘 자동 조명(또는 수동 전환), 선박 항해등, 방파제 등대 점멸, 부산항대교 야경 LED, 실시간 기상(바람·안개·비) 반영.

## 로컬 실행 (무빌드)

```bash
python3 -m http.server 8080 --directory public
# 브라우저에서 http://localhost:8080/?lang=ko 열기
```

## 라이선스 및 출처 (3분리)

- **소스 코드:** MIT License ([LICENSE](./LICENSE))
- **씬 시각 리소스·문구:** CC BY-SA 4.0 ([LICENSE-ASSETS.md](./LICENSE-ASSETS.md))
- **외부 오픈 데이터:**
  - 지도: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL)
  - 선박 AIS: [Open Waters AIS](https://openwaters.io/ais/) · [AISHub](https://www.aishub.net) (비상업·개인 오픈소스 용도, 항해용 사용 금지)
  - 기상: NOAA / Aviation Weather Center METAR (`RKPK`)
