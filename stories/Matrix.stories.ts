import type { Meta, StoryObj } from "@storybook/html";
import {
  createControlDock,
  createScenePanel,
  createTimeBar,
  createVesselCard,
} from "../src/design-system/patterns";
import { t } from "../src/i18n";
import type { Locale, ThemeName } from "../src/types/diorama";

const meta: Meta = {
  title: "Verification/Theme x Locale Matrix",
  tags: ["autodocs"],
};

export default meta;

/**
 * 6-cell visual regression matrix (Day / Dusk / Night x EN / KO)
 * Verifies WCAG contrast, keep-all Korean line breaks, and icon clarity simultaneously.
 */
export const SixCellMatrix: StoryObj = {
  render: () => {
    const grid = document.createElement("div");
    grid.className = "sb-matrix-grid";

    const themes: ThemeName[] = ["day", "dusk", "night"];
    const locales: Locale[] = ["en", "ko"];

    for (const theme of themes) {
      for (const locale of locales) {
        const cell = document.createElement("section");
        cell.className = "sb-matrix-cell";
        cell.dataset.theme = theme;
        cell.lang = locale;

        const heading = document.createElement("div");
        heading.className = "ld-mono";
        heading.style.fontSize = "12px";
        heading.style.fontWeight = "600";
        heading.style.color = "var(--text-primary)";
        heading.style.background = "var(--surface-panel)";
        heading.style.padding = "6px 10px";
        heading.style.borderRadius = "6px";
        heading.style.border = "1px solid var(--border-subtle)";
        heading.textContent = `Theme: ${theme.toUpperCase()}  |  Locale: ${locale.toUpperCase()}`;
        cell.appendChild(heading);

        const scenePanel = createScenePanel({
          brand: t("brand", null, locale),
          sceneTitle:
            theme === "dusk"
              ? t("sceneNewTitle", null, locale)
              : t("sceneNorthTitle", null, locale),
          sceneCode: theme === "dusk" ? "KRPUS · W" : "KRPUS · N",
          activeSceneId: theme === "dusk" ? "busan-new-port" : "busan-north-port",
          sceneSwitcherAriaLabel: t("sceneSwitcherLabel", null, locale),
          scenes: [
            {
              id: "busan-north-port",
              label: t("sceneNorthShort", null, locale),
              code: "KRPUS · N",
            },
            {
              id: "busan-new-port",
              label: t("sceneNewShort", null, locale),
              code: "KRPUS · W",
            },
          ],
          clockText: `19:42:18 ${t("localTimeKst", null, locale)}`,
          weatherText: `14°C · 9 ${t("windUnit", null, locale)}`,
          stats: {
            vesselsLabel: t("vesselsInView", null, locale),
            vesselsCount: 36,
            underwayLabel: t("underway", null, locale),
            underwayCount: 10,
            mooredLabel: t("moored", null, locale),
            mooredCount: 26,
          },
          actions: {
            tvLabel: t("tvMode", null, locale),
            tvActive: false,
            collectionLabel: t("collection", null, locale),
            collectionCount: 36,
            aboutAriaLabel: t("about", null, locale),
          },
          log: {
            title: t("portLogTitle", null, locale),
            emptyText: t("portLogEmpty", null, locale),
            items: [
              {
                id: "m1",
                time: "19:40",
                text: t(
                  "logBerth",
                  { name: "SEONG HEE", zone: t("zonePassenger", null, locale) },
                  locale
                ),
              },
            ],
            open: true,
          },
        });
        cell.appendChild(scenePanel);

        const timeBar = createTimeBar({
          mode: theme === "day" ? "live" : "replay",
          badgeVariant: theme === "day" ? "live" : "replay",
          badgeLabel:
            theme === "day"
              ? t("modeLiveBadge", null, locale)
              : t("modeReplayBadge", null, locale),
          playing: true,
          progress: 0.52,
          speed: 180,
          replayClockText: `18:10 ${t("localTimeKst", null, locale)}`,
          labels: {
            modeAria: t("modeAria", null, locale),
            live: t("modeLive", null, locale),
            replay: t("modeReplay", null, locale),
            play: t("play", null, locale),
            pause: t("pause", null, locale),
            scrubberAria: t("scrubberAria", null, locale),
            speedAria: t("speedAria", null, locale),
          },
        });
        cell.appendChild(timeBar.el);

        const dock = createControlDock({
          locale,
          themeMode: theme,
          labels: {
            localeAria: t("localeAria", null, locale),
            themeAria: t("themeAria", null, locale),
            themeAuto: t("themeAuto", null, locale),
            themeDay: t("themeDay", null, locale),
            themeDusk: t("themeDusk", null, locale),
            themeNight: t("themeNight", null, locale),
            zoomIn: t("zoomIn", null, locale),
            zoomOut: t("zoomOut", null, locale),
            recenter: t("resetView", null, locale),
          },
        });
        cell.appendChild(dock);

        const card = createVesselCard({
          name: "CORCOVADO",
          category: "cargo",
          categoryLabel: t("typeCargo", null, locale),
          flagAndMmsi: "MH · 538009876",
          speedText: `12.6 ${t("knots", null, locale)}`,
          courseText: "018° / 019°",
          dimensionsText: `299${t("meters", null, locale)} × 48${t("meters", null, locale)}`,
          destinationText: t("notAvailable", null, locale),
          statusText: t("navUnderway", null, locale),
          trackText: t("trackPointsCount", { n: 57 }, locale),
          following: true,
          labels: {
            speed: t("vesselSpeed", null, locale),
            course: t("vesselCourse", null, locale),
            dimensions: t("vesselDimensions", null, locale),
            destination: t("vesselDestination", null, locale),
            status: t("vesselStatus", null, locale),
            track: t("trackPoints", null, locale),
            follow: t("followVessel", null, locale),
            following: t("followingVessel", null, locale),
            close: t("close", null, locale),
          },
        });
        cell.appendChild(card);

        grid.appendChild(cell);
      }
    }

    return grid;
  },
};
