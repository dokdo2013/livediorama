export const en = {
  brand: "LiveDiorama",
  sceneNorthTitle: "Busan North Port",
  sceneNorthShort: "North Port",
  sceneNewTitle: "Busan New Port",
  sceneNewShort: "New Port",
  sceneSwitcherLabel: "Select harbor scene",
  loadingTitle: "Opening {scene}...",
  loadingSubtitle: "Loading harbor chart geometry and real AIS tracks",

  // Modes & controls
  modeLive: "Live",
  modeReplay: "6h Timelapse",
  modeLiveBadge: "LIVE AIS",
  modeReplayBadge: "REPLAY",
  modeFallbackBadge: "SAMPLE REPLAY",
  modeOfflineBadge: "OFFLINE",
  modeAria: "Time mode",
  localeAria: "Language",
  themeAria: "Lighting theme",
  scrubberAria: "Replay timeline",
  speedAria: "Replay speed",
  play: "Play",
  pause: "Pause",
  speed: "Speed",
  tvMode: "TV Mode",
  tvModeExit: "Exit TV Mode",
  switchScene: "Switch Port",
  collection: "Spotted",
  about: "About",
  resetView: "Reset View",
  zoomIn: "Zoom In",
  zoomOut: "Zoom Out",

  // Atmosphere / lighting
  themeAuto: "Auto (KST)",
  themeDay: "Day",
  themeDusk: "Dusk",
  themeNight: "Night",

  // Harbor stats & weather
  vesselsInView: "Vessels",
  underway: "Underway",
  moored: "Moored",
  weatherLabel: "Harbor Weather",
  windUnit: "kt",
  localTimeKst: "KST",

  // Harbor activity log
  portLogTitle: "Harbor Activity Log",
  portLogEmpty: "Watching the harbor channel for vessel movements...",
  logUnderway: "{name} cruising at {sog} kt ({zone})",
  logBridgePass: "{name} passing under Busan Harbor Bridge",
  logBerth: "{name} berthed / stationary near {zone}",
  logFerryDepart: "Ferry {name} navigating the harbor channel",
  logFallbackNotice: "Playing recorded 6h real Busan AIS replay (switch to Live anytime)",
  logLiveConnected: "Connected to live Open Waters AIS feed ({n} vessels)",
  logSceneSwitched: "Switched diorama to {scene}",

  // Zones — Busan North Port
  zoneBridge: "Busan Harbor Bridge",
  zonePassenger: "Int'l Passenger Terminal",
  zoneJaseongdae: "Jaseongdae Pier",
  zoneSinseondae: "Sinseondae Terminal",
  zoneGamman: "Gamman Pier",
  zoneUam: "Uam Pier",
  zoneYeongdo: "Yeongdo Coast",
  zoneChannel: "Outer Channel",
  zoneInnerHarbor: "North Port Basin",

  // Zones — Busan New Port
  zoneNewNorthTerminal: "North Container Terminal",
  zoneNewWestTerminal: "West Automated Terminal",
  zoneNewSouthTerminal: "South Container Terminal",
  zoneNewFeederPier: "Feeder & Multi-Purpose Pier",
  zoneNewGadeokChannel: "Gadeokdo Approach Channel",
  zoneNewGadeokdo: "Gadeokdo Coast",
  zoneNewBasin: "Busan New Port Basin",

  // Vessel detail card
  vesselType: "Class",
  vesselDimensions: "Size",
  vesselSpeed: "Speed",
  vesselCourse: "Heading / COG",
  vesselDestination: "Destination",
  vesselMmsi: "MMSI",
  vesselFlag: "Flag",
  vesselStatus: "Status",
  followVessel: "Follow",
  followingVessel: "Following",
  close: "Close",
  unknown: "Unknown",
  notAvailable: "N/A",
  meters: "m",
  knots: "kt",
  trackPoints: "6h Track",
  trackPointsCount: "{n} pts",

  // Ship categories
  typeCargo: "Cargo / Container",
  typeTanker: "Tanker",
  typePassenger: "Passenger / Ferry",
  typeTug: "Tug / Pilot / Service",
  typeFishing: "Fishing Vessel",
  typePleasure: "Yacht / Pleasure",
  typeOther: "Other Vessel",

  // Nav statuses
  navUnderway: "Under way (engine)",
  navAnchored: "At anchor",
  navMoored: "Moored",
  navFishing: "Engaged in fishing",
  navRestricted: "Restricted maneuverability",
  navUnknown: "Active AIS",

  // Collection modal
  collectionTitle: "Spotted Vessels",
  collectionSubtitle: "Ships observed in this session across {scene}",
  collectionEmpty: "Watch live or timelapse traffic to log vessels.",
  filterAll: "All",

  // About / Attribution modal
  aboutTitle: "About LiveDiorama",
  aboutIntro:
    "LiveDiorama is an open-source collection of real-time 2D miniature dioramas powered by public open data. Switch between Busan North Port and Busan New Port (KRPUS) with real vessel dimensions, Day/Dusk/Night harbor lighting, and 6-hour timelapse replay.",
  aboutDataTitle: "Open Data & Attribution",
  aboutMapCredit: "Map geometry © OpenStreetMap contributors (ODbL)",
  aboutAisCredit:
    "Vessel AIS: Open Waters AIS (openwaters.io/ais) & AISHub (aishub.net) — non-commercial open-source use, not for navigation.",
  aboutWeatherCredit: "Weather: NOAA / Aviation Weather Center METAR (RKPK Gimhae/Busan).",
  aboutVtsNote:
    "Note: Live maritime VHF voice streaming is restricted under Korean telecommunications law, so harbor events are derived from open AIS and public port metadata.",
  aboutOpenSource: "GitHub Repository",
  aboutStorybook: "Design System Storybook",
  aboutNextScene: "Next planned scenes: Seoul Station (Rail) & Incheon Airport (Aviation)",

  // World Atlas & Multi-domain
  worldAtlas: "World Atlas",
  worldAtlasTitle: "Global Diorama Atlas",
  worldAtlasSubtitle: "Explore live miniature models and planned multi-domain blueprints worldwide",
  backToScene: "Return to Harbor",
  enterDiorama: "Open Diorama",
  proposeScene: "Contribute Scene",
  domainAll: "All",
  domainMaritime: "Maritime",
  domainRail: "Rail",
  domainTransit: "Bus",
  domainAviation: "Aviation",
  statusLive: "LIVE",
  statusBlueprint: "BLUEPRINT",
  dataSources: "Open Data Feeds",
  verticalLayers: "Vertical Layers",
  berthScheduleSource: "Official Berth Schedule",
  aisSource: "Live AIS",
  vesselSource: "Source",
  vesselBerth: "Terminal / Berth",
  logBerthSynced: "Synced {n} berthed ships from official terminal schedules (PNIT/PNC/HPNT/BNCT)",

  // Seasonality & Atlas UX
  seasonToggleLabel: "Holiday Season",
  seasonChristmasOn: "Christmas Decor: On",
  seasonChristmasOff: "Christmas Decor: Off",
  atlasRegionAria: "Jump to region",
  atlasClickToEnter: "Click pin to open diorama",
  atlasClickToZoom: "Click cluster to zoom in",
} as const;

export type MessageKey = keyof typeof en;
