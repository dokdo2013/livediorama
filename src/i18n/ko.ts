import type { MessageKey } from "./en";

export const ko: Record<MessageKey, string> = {
  brand: "LiveDiorama",
  sceneNorthTitle: "부산항 북항",
  sceneNorthShort: "북항",
  sceneNewTitle: "부산항 신항",
  sceneNewShort: "신항",
  sceneSwitcherLabel: "항만 씬 선택",
  loadingTitle: "{scene}을(를) 여는 중...",
  loadingSubtitle: "항만 지형과 실제 선박 AIS 항적을 불러오고 있습니다",

  // Modes & controls
  modeLive: "실시간",
  modeReplay: "6시간 타임랩스",
  modeLiveBadge: "LIVE AIS",
  modeReplayBadge: "타임랩스",
  modeFallbackBadge: "샘플 리플레이",
  modeOfflineBadge: "연결 끊김",
  modeAria: "시간 모드",
  localeAria: "언어 선택",
  themeAria: "조명 테마",
  scrubberAria: "타임랩스 시점 조절",
  speedAria: "재생 배속",
  play: "재생",
  pause: "일시정지",
  speed: "배속",
  tvMode: "TV 모드",
  tvModeExit: "TV 모드 종료",
  switchScene: "항구 전환",
  collection: "선박 도감",
  about: "정보",
  resetView: "시점 초기화",
  zoomIn: "확대",
  zoomOut: "축소",

  // Atmosphere / lighting
  themeAuto: "자동 (KST)",
  themeDay: "주간",
  themeDusk: "노을",
  themeNight: "야간",

  // Harbor stats & weather
  vesselsInView: "선박",
  underway: "항해 중",
  moored: "정박·접안",
  weatherLabel: "부산 기상",
  windUnit: "노트",
  localTimeKst: "KST",

  // Harbor activity log
  portLogTitle: "항만 동향 로그",
  portLogEmpty: "항로의 선박 움직임을 관측하고 있습니다...",
  logUnderway: "{name}, {sog}노트로 항해 중 ({zone})",
  logBridgePass: "{name}, 부산항대교 아래 통과",
  logBerth: "{name}, {zone} 부근 정박·접안",
  logFerryDepart: "여객선 {name}, 항로 운항 중",
  logFallbackNotice: "실제 부산항 6시간 녹화 리플레이 재생 중 (실시간 전환 가능)",
  logLiveConnected: "실시간 Open Waters AIS 피드 연결됨 ({n}척 관측)",
  logSceneSwitched: "{scene} 디오라마로 전환됨",

  // Zones — Busan North Port
  zoneBridge: "부산항대교",
  zonePassenger: "국제여객터미널",
  zoneJaseongdae: "자성대부두",
  zoneSinseondae: "신선대부두",
  zoneGamman: "감만부두",
  zoneUam: "우암부두",
  zoneYeongdo: "영도 연안",
  zoneChannel: "외항 입출항로",
  zoneInnerHarbor: "북항 내항",

  // Zones — Busan New Port
  zoneNewNorthTerminal: "신항 북컨테이너부두",
  zoneNewWestTerminal: "신항 서컨테이너부두",
  zoneNewSouthTerminal: "신항 남컨테이너부두",
  zoneNewFeederPier: "다목적·피더부두",
  zoneNewGadeokChannel: "가덕수도 진입항로",
  zoneNewGadeokdo: "가덕도 연안",
  zoneNewBasin: "부산신항 내항",

  // Vessel detail card
  vesselType: "선종",
  vesselDimensions: "선체 크기",
  vesselSpeed: "속도",
  vesselCourse: "선수방위 / 침로",
  vesselDestination: "목적지",
  vesselMmsi: "MMSI",
  vesselFlag: "선적국",
  vesselStatus: "항해 상태",
  followVessel: "따라가기",
  followingVessel: "추적 중",
  close: "닫기",
  unknown: "정보 없음",
  notAvailable: "정보 없음",
  meters: "m",
  knots: "kt",
  trackPoints: "6시간 항적",
  trackPointsCount: "{n}개 지점",

  // Ship categories
  typeCargo: "화물·컨테이너선",
  typeTanker: "유조선·탱커",
  typePassenger: "여객선·페리",
  typeTug: "예인선·도선·작업선",
  typeFishing: "어선",
  typePleasure: "요트·레저선",
  typeOther: "기타 선박",

  // Nav statuses
  navUnderway: "항해 중 (기관)",
  navAnchored: "묘박 중",
  navMoored: "접안 중",
  navFishing: "조업 중",
  navRestricted: "조종제한선",
  navUnknown: "AIS 수신 중",

  // Collection modal
  collectionTitle: "관측 선박 도감",
  collectionSubtitle: "이번 세션에서 {scene}에 나타난 선박 목록",
  collectionEmpty: "실시간 또는 타임랩스 화면에서 선박을 관측해 보세요.",
  filterAll: "전체",

  // About / Attribution modal
  aboutTitle: "LiveDiorama 소개",
  aboutIntro:
    "LiveDiorama는 실시간 공공·오픈 데이터를 2D 미니어처 웹 디오라마로 그려내는 오픈소스 프로젝트입니다. 부산항 북항과 부산항 신항(KRPUS)을 자유롭게 전환하며 실제 선박 크기·방위, 주간·노을·야간 조명, 6시간 타임랩스 리플레이를 감상할 수 있습니다.",
  aboutDataTitle: "오픈 데이터 및 출처",
  aboutMapCredit: "지도 지형 © OpenStreetMap contributors (ODbL)",
  aboutAisCredit:
    "선박 AIS: Open Waters AIS (openwaters.io/ais) · AISHub (aishub.net) — 비상업 오픈소스 용도, 항해용 사용 금지.",
  aboutWeatherCredit: "기상 정보: NOAA / Aviation Weather Center METAR (RKPK 김해·부산).",
  aboutVtsNote:
    "안내: 대한민국 통신비밀보호법·전파법상 해상 VHF 관제 음성 중계는 제한되므로, 항만 동향 로그는 공개 AIS 및 공공 항만 데이터 기반으로 생성합니다.",
  aboutOpenSource: "GitHub 저장소",
  aboutStorybook: "디자인 시스템 스토리북",
  aboutNextScene: "다음 예정 씬: 서울역 플랫폼(철도) 및 인천공항(항공)",

  // World Atlas & Multi-domain
  worldAtlas: "세계지도",
  worldAtlasTitle: "글로벌 디오라마 아틀라스",
  worldAtlasSubtitle: "전 세계 라이브 디오라마와 철도·항공·항만 확장 설계도를 탐색하세요",
  backToScene: "항구로 돌아가기",
  enterDiorama: "디오라마 열기",
  proposeScene: "새 씬 기여하기",
  domainAll: "전체",
  domainMaritime: "항만·해상",
  domainRail: "철도·역사",
  domainTransit: "고속버스",
  domainAviation: "공항·항공",
  statusLive: "라이브",
  statusBlueprint: "설계도",
  dataSources: "오픈 데이터 소스",
  verticalLayers: "수직 레이어",
  berthScheduleSource: "공식 선석배정",
  aisSource: "실시간 AIS",
  vesselSource: "데이터 출처",
  vesselBerth: "터미널 / 선석",
  logBerthSynced: "공식 터미널 선석배정(PNIT·PNC·HPNT·BNCT) {n}척 동기화됨",

  // Seasonality & Atlas UX
  seasonToggleLabel: "시즌 연출",
  seasonChristmasOn: "크리스마스 연출 켜짐",
  seasonChristmasOff: "크리스마스 연출 꺼짐",
  atlasRegionAria: "권역 바로가기",
  atlasClickToEnter: "핀을 눌러 바로 입장",
  atlasClickToZoom: "클러스터를 눌러 확대",
};
