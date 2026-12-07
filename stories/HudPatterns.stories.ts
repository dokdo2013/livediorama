import type { Meta, StoryObj } from "@storybook/html";
import {
  createCatalogSceneCard,
  createControlDock,
  createEntityInspectorCard,
  createLoadingCover,
  createMapLabelSpecimen,
  createMonitorOverlay,
  createScenePanel,
  createSceneSwitcher,
  createTimeBar,
  createVesselCard,
  createWorldAtlasPanel,
} from "../src/design-system/patterns";
import { createPanel } from "../src/design-system/primitives";
import type { IconName } from "../src/design-system/icons";
import type { FlightRouteInfo } from "../src/adapters/adsb-flights";
import { describeFlightRoute, type FlightRouteRowId } from "../src/core/flight-route";
import { GLOBAL_SCENE_CATALOG } from "../src/scenes/registry";
import { pickLocale, t } from "../src/i18n";
import type { Locale } from "../src/types/diorama";

const meta: Meta = {
  title: "HUD Patterns/Components",
  tags: ["autodocs"],
};

export default meta;

function getStoryLocale(globals: Record<string, unknown>): Locale {
  return globals.locale === "ko" ? "ko" : "en";
}

export const SceneSwitcher: StoryObj = {
  render: (_args, { globals }) => {
    const loc = getStoryLocale(globals);
    const panel = createPanel(false);
    panel.style.padding = "16px";
    panel.style.maxWidth = "320px";
    panel.appendChild(
      createSceneSwitcher({
        activeSceneId: "seoul-station",
        ariaLabel: t("sceneSwitcherLabel", null, loc),
        scenes: [
          { id: "busan-north-port", label: t("sceneNorthShort", null, loc), code: "KRPUS · N", domain: "maritime" },
          { id: "busan-new-port", label: t("sceneNewShort", null, loc), code: "KRPUS · W", domain: "maritime" },
          { id: "seoul-station", label: loc === "ko" ? "서울역" : "Seoul Stn", code: "KRSEL · RAIL", domain: "rail" },
          { id: "seoul-express-bus", label: loc === "ko" ? "고속터미널" : "Express Bus", code: "KRSEL · BUS", domain: "transit" },
        ],
      })
    );
    return panel;
  },
};

export const ScenePanelExplore: StoryObj = {
  render: (_args, { globals }) => {
    const loc = getStoryLocale(globals);
    const wrap = document.createElement("div");
    wrap.style.width = "316px";
    wrap.appendChild(
      createScenePanel({
        brand: t("brand", null, loc),
        sceneTitle: t("sceneNewTitle", null, loc),
        sceneCode: "KRPUS · W",
        activeSceneId: "busan-new-port",
        sceneSwitcherAriaLabel: t("sceneSwitcherLabel", null, loc),
        scenes: [
          { id: "busan-north-port", label: t("sceneNorthShort", null, loc), code: "KRPUS · N" },
          { id: "busan-new-port", label: t("sceneNewShort", null, loc), code: "KRPUS · W" },
        ],
        clockText: `19:42:18 ${t("localTimeKst", null, loc)}`,
        weatherText: `14°C · 9 ${t("windUnit", null, loc)}`,
        stats: {
          vesselsLabel: t("vesselsInView", null, loc),
          vesselsCount: 10,
          underwayLabel: t("underway", null, loc),
          underwayCount: 6,
          mooredLabel: t("moored", null, loc),
          mooredCount: 4,
        },
        actions: {
          tvLabel: t("tvMode", null, loc),
          tvActive: false,
          collectionLabel: t("collection", null, loc),
          collectionCount: 10,
          aboutAriaLabel: t("about", null, loc),
        },
        log: {
          title: t("portLogTitle", null, loc),
          emptyText: t("portLogEmpty", null, loc),
          items: [
            {
              id: "1",
              time: "19:41",
              text: t(
                "logUnderway",
                {
                  name: "CORCOVADO",
                  sog: "11.4",
                  zone: t("zoneNewGadeokChannel", null, loc),
                },
                loc
              ),
              vesselId: "v1",
            },
            {
              id: "2",
              time: "19:38",
              text: t(
                "logBerth",
                {
                  name: "SEASMILE",
                  zone: t("zoneNewNorthTerminal", null, loc),
                },
                loc
              ),
              vesselId: "v2",
            },
            {
              id: "3",
              time: "19:30",
              text: t("logFallbackNotice", null, loc),
            },
          ],
          open: true,
        },
      })
    );
    return wrap;
  },
};

export const ControlDock: StoryObj = {
  render: (_args, { globals }) => {
    const loc = getStoryLocale(globals);
    return createControlDock({
      locale: loc,
      themeMode: "auto",
      labels: {
        localeAria: t("localeAria", null, loc),
        themeAria: t("themeAria", null, loc),
        themeAuto: t("themeAuto", null, loc),
        themeDay: t("themeDay", null, loc),
        themeDusk: t("themeDusk", null, loc),
        themeNight: t("themeNight", null, loc),
        zoomIn: t("zoomIn", null, loc),
        zoomOut: t("zoomOut", null, loc),
        recenter: t("resetView", null, loc),
      },
    });
  },
};

export const TimeBarReplay: StoryObj = {
  render: (_args, { globals }) => {
    const loc = getStoryLocale(globals);
    const handle = createTimeBar({
      mode: "replay",
      badgeVariant: "replay",
      badgeLabel: t("modeReplayBadge", null, loc),
      playing: true,
      progress: 0.44,
      speed: 180,
      replayClockText: `17:24 ${t("localTimeKst", null, loc)}`,
      labels: {
        modeAria: t("modeAria", null, loc),
        live: t("modeLive", null, loc),
        replay: t("modeReplay", null, loc),
        play: t("play", null, loc),
        pause: t("pause", null, loc),
        scrubberAria: t("scrubberAria", null, loc),
        speedAria: t("speedAria", null, loc),
      },
    });
    return handle.el;
  },
};

export const TimeBarLive: StoryObj = {
  render: (_args, { globals }) => {
    const loc = getStoryLocale(globals);
    const handle = createTimeBar({
      mode: "live",
      badgeVariant: "live",
      badgeLabel: t("modeLiveBadge", null, loc),
      playing: true,
      progress: 1,
      speed: 180,
      replayClockText: `19:42 ${t("localTimeKst", null, loc)}`,
      labels: {
        modeAria: t("modeAria", null, loc),
        live: t("modeLive", null, loc),
        replay: t("modeReplay", null, loc),
        play: t("play", null, loc),
        pause: t("pause", null, loc),
        scrubberAria: t("scrubberAria", null, loc),
        speedAria: t("speedAria", null, loc),
      },
    });
    return handle.el;
  },
};

export const VesselCardCargo: StoryObj = {
  render: (_args, { globals }) => {
    const loc = getStoryLocale(globals);
    const wrap = document.createElement("div");
    wrap.style.width = "316px";
    wrap.appendChild(
      createVesselCard({
        name: "CORCOVADO",
        category: "cargo",
        categoryLabel: t("typeCargo", null, loc),
        flagAndMmsi: "MH · 538009876",
        speedText: `12.6 ${t("knots", null, loc)}`,
        courseText: "018° / 019°",
        dimensionsText: `299${t("meters", null, loc)} × 48${t("meters", null, loc)}`,
        destinationText: "KR PUS NEW PORT",
        statusText: t("navUnderway", null, loc),
        trackText: t("trackPointsCount", { n: 57 }, loc),
        following: true,
        labels: {
          speed: t("vesselSpeed", null, loc),
          course: t("vesselCourse", null, loc),
          dimensions: t("vesselDimensions", null, loc),
          destination: t("vesselDestination", null, loc),
          status: t("vesselStatus", null, loc),
          track: t("trackPoints", null, loc),
          follow: t("followVessel", null, loc),
          following: t("followingVessel", null, loc),
          close: t("close", null, loc),
        },
      })
    );
    return wrap;
  },
};

const SAMPLE_FLIGHT_ROUTE: FlightRouteInfo = {
  origin: { icao: "RKSI", iata: "ICN", city: "Seoul", name: "Incheon Int'l", timezone: "Asia/Seoul" },
  destination: { icao: "KJFK", iata: "JFK", city: "New York", name: "John F Kennedy Intl", timezone: "America/New_York" },
  terminalOrigin: "2",
  gateOrigin: "233",
  terminalDestination: "1",
  gateDestination: "5",
  status: "En Route / On Time",
  registration: "HL8208",
  aircraftType: "B77W",
  scheduledOut: "2026-12-07T01:00:00Z",
  estimatedOut: "2026-12-07T01:05:00Z",
  actualOut: "2026-12-07T01:12:00Z",
  scheduledIn: "2026-12-07T15:10:00Z",
  estimatedIn: "2026-12-07T14:52:00Z",
  actualIn: null,
  flightNumber: "KE81",
  operator: "KE",
};

export const AircraftCardRoute: StoryObj = {
  render: (_args, { globals }) => {
    const loc = getStoryLocale(globals);
    const rows = describeFlightRoute(
      SAMPLE_FLIGHT_ROUTE,
      {
        terminal: t("flightTerminal", null, loc),
        gate: t("flightGate", null, loc),
        scheduled: t("flightTimeScheduled", null, loc),
        estimated: t("flightTimeEstimated", null, loc),
        actual: t("flightTimeActual", null, loc),
        communityRouteSource: t("flightRouteSourceCommunity", null, loc),
      },
      loc === "ko" ? "ko-KR" : "en-GB"
    );
    const rowMeta: Record<FlightRouteRowId, { term: string; icon: IconName; mono?: boolean }> = {
      route: { term: t("busRoute", null, loc), icon: "track" },
      routeSource: { term: t("flightRouteSource", null, loc), icon: "info" },
      departure: { term: t("flightDeparture", null, loc), icon: "clock", mono: true },
      originGate: { term: t("flightOriginGate", null, loc), icon: "destination" },
      arrival: { term: t("flightArrival", null, loc), icon: "clock", mono: true },
      destinationGate: { term: t("flightDestinationGate", null, loc), icon: "destination" },
      status: { term: t("flightStatus", null, loc), icon: "info" },
      aircraft: { term: t("flightAircraftReg", null, loc), icon: "id", mono: true },
    };
    const wrap = document.createElement("div");
    wrap.style.width = "316px";
    wrap.appendChild(
      createEntityInspectorCard({
        name: "KAL081",
        subtitle: "Korean Air · KE81 · B77W",
        icon: "aviation",
        fields: [
          { term: t("flightAltitude", null, loc), value: "3200 m", icon: "layers", mono: true },
          { term: t("flightGroundSpeed", null, loc), value: `286 ${t("knots", null, loc)}`, icon: "speed", mono: true },
          { term: t("flightPhase", null, loc), value: t("flightPhaseClimb", null, loc), icon: "live" },
          ...rows.map((row) => ({ ...rowMeta[row.id], value: row.value })),
        ],
        following: false,
        labels: {
          follow: t("followVessel", null, loc),
          following: t("followingVessel", null, loc),
          close: t("close", null, loc),
        },
      })
    );
    return wrap;
  },
};

export const MapLabelSpecimens: StoryObj = {
  render: () => {
    const panel = createPanel(false);
    panel.style.padding = "18px";
    panel.style.display = "flex";
    panel.style.flexWrap = "wrap";
    panel.style.gap = "10px";

    panel.appendChild(createMapLabelSpecimen({ text: "Busan Harbor Bridge", icon: "harbor" }));
    panel.appendChild(createMapLabelSpecimen({ text: "PEGASUS GRACE" }));
    panel.appendChild(createMapLabelSpecimen({ text: "JINDALLAE", speed: "8.4kt" }));
    panel.appendChild(
      createMapLabelSpecimen({ text: "CORCOVADO", speed: "12.6kt", selected: true })
    );
    return panel;
  },
};

export const MonitorOverlayTV: StoryObj = {
  render: (_args, { globals }) => {
    const loc = getStoryLocale(globals);
    const wrap = document.createElement("div");
    wrap.style.position = "relative";
    wrap.style.height = "520px";
    wrap.dataset.surface = "monitor";

    const overlay = createMonitorOverlay({
      clockText: `21:15:08 ${t("localTimeKst", null, loc)}`,
      sceneTitle: t("sceneNorthTitle", null, loc),
      sceneCode: "KRPUS · N",
      badgeVariant: "live",
      badgeLabel: t("modeLiveBadge", null, loc),
      tickerText: `21:14  ${t("logBridgePass", { name: "SEONG HEE" }, loc)}`,
      stats: {
        vesselsLabel: t("vesselsInView", null, loc),
        vesselsCount: 36,
        underwayLabel: t("underway", null, loc),
        underwayCount: 9,
        mooredLabel: t("moored", null, loc),
        mooredCount: 27,
      },
      labels: {
        exitTv: t("tvModeExit", null, loc),
        switchScene: t("switchScene", null, loc),
      },
    });
    overlay.style.position = "absolute";
    overlay.style.display = "flex";
    wrap.appendChild(overlay);
    return wrap;
  },
};

export const LoadingCover: StoryObj = {
  render: (_args, { globals }) => {
    const loc = getStoryLocale(globals);
    const wrap = document.createElement("div");
    wrap.style.position = "relative";
    wrap.style.height = "340px";
    const cover = createLoadingCover({
      title: t("loadingTitle", { scene: t("sceneNewTitle", null, loc) }, loc),
      subtitle: t("loadingSubtitle", null, loc),
    });
    cover.style.position = "absolute";
    wrap.appendChild(cover);
    return wrap;
  },
};

export const WorldAtlasExplorer: StoryObj = {
  render: (_args, { globals }) => {
    const loc = getStoryLocale(globals);
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexWrap = "wrap";
    wrap.style.gap = "16px";
    wrap.style.alignItems = "flex-start";

    const panelWrap = document.createElement("div");
    panelWrap.style.width = "316px";
    panelWrap.appendChild(
      createWorldAtlasPanel({
        brand: t("brand", null, loc),
        title: t("worldAtlasTitle", null, loc),
        subtitle: t("worldAtlasSubtitle", null, loc),
        backLabel: t("backToScene", null, loc),
        domainFilter: "all",
        selectedSceneId: "seoul-station",
        domainLabels: {
          aria: t("sceneSwitcherLabel", null, loc),
          all: t("domainAll", null, loc),
          maritime: t("domainMaritime", null, loc),
          rail: t("domainRail", null, loc),
          transit: t("domainTransit", null, loc),
          aviation: t("domainAviation", null, loc),
        },
        statusLabels: {
          live: t("statusLive", null, loc),
          blueprint: t("statusBlueprint", null, loc),
        },
        regionAriaLabel: t("atlasRegionAria", null, loc),
        regions: [
          { id: "global", label: loc === "ko" ? "세계 전체" : "Global" },
          { id: "americas", label: loc === "ko" ? "미주" : "Americas" },
          { id: "europe", label: loc === "ko" ? "유럽" : "Europe" },
          { id: "east-asia", label: loc === "ko" ? "동아시아" : "East Asia" },
          { id: "korea", label: loc === "ko" ? "한국" : "Korea" },
        ],
        onSelectRegion: () => {},
        scenes: GLOBAL_SCENE_CATALOG.map((s) => ({
          id: s.id,
          domain: s.domain,
          status: s.status,
          name: pickLocale(s.nameEn, s.nameKo, loc),
          code: s.code,
          countryCode: s.countryCode,
          summary: pickLocale(s.summaryEn, s.summaryKo, loc),
        })),
      })
    );
    wrap.appendChild(panelWrap);

    const railEntry = GLOBAL_SCENE_CATALOG.find((s) => s.id === "seoul-station")!;
    const cardWrap = document.createElement("div");
    cardWrap.style.width = "316px";
    cardWrap.appendChild(
      createCatalogSceneCard({
        id: railEntry.id,
        domain: railEntry.domain,
        status: railEntry.status,
        name: pickLocale(railEntry.nameEn, railEntry.nameKo, loc),
        code: railEntry.code,
        countryCode: railEntry.countryCode,
        summary: pickLocale(railEntry.summaryEn, railEntry.summaryKo, loc),
        feeds: railEntry.feeds,
        verticalLayers: railEntry.verticalLayers,
        labels: {
          statusLive: t("statusLive", null, loc),
          statusBlueprint: t("statusBlueprint", null, loc),
          feedsTitle: t("dataSources", null, loc),
          layersTitle: t("verticalLayers", null, loc),
          enterDiorama: t("enterDiorama", null, loc),
          proposeScene: t("proposeScene", null, loc),
          close: t("close", null, loc),
        },
        contributeUrl: "https://github.com/dokdo2013/livediorama",
      })
    );
    wrap.appendChild(cardWrap);

    return wrap;
  },
};
