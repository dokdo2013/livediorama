import type { Meta, StoryObj } from "@storybook/html";
import {
  createControlDock,
  createLoadingCover,
  createMapLabelSpecimen,
  createMonitorOverlay,
  createScenePanel,
  createSceneSwitcher,
  createTimeBar,
  createVesselCard,
} from "../src/design-system/patterns";
import { createPanel } from "../src/design-system/primitives";
import { t } from "../src/i18n";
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
        activeSceneId: "busan-new-port",
        ariaLabel: t("sceneSwitcherLabel", null, loc),
        scenes: [
          { id: "busan-north-port", label: t("sceneNorthShort", null, loc), code: "KRPUS · N" },
          { id: "busan-new-port", label: t("sceneNewShort", null, loc), code: "KRPUS · W" },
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
