import type { Meta, StoryObj } from "@storybook/html";
import {
  createButton,
  createDataRow,
  createIconButton,
  createPanel,
  createScrubber,
  createSegmentedControl,
  createStatItem,
  createStatusBadge,
} from "../src/design-system/primitives";

const meta: Meta = {
  title: "Primitives/Controls",
  tags: ["autodocs"],
};

export default meta;

export const Buttons: StoryObj = {
  render: () => {
    const panel = createPanel(false);
    panel.style.padding = "18px";
    panel.style.display = "flex";
    panel.style.flexWrap = "wrap";
    panel.style.gap = "10px";
    panel.style.alignItems = "center";

    panel.appendChild(createButton({ label: "Default", icon: "follow" }));
    panel.appendChild(createButton({ label: "Following", icon: "unfollow", variant: "solid" }));
    panel.appendChild(
      createButton({ label: "Spotted", icon: "collection", count: 36, variant: "subtle" })
    );
    panel.appendChild(createButton({ label: "Ghost Action", icon: "info", variant: "ghost" }));
    panel.appendChild(createButton({ label: "Disabled", icon: "tv-mode", disabled: true }));
    panel.appendChild(createIconButton({ icon: "zoom-in", ariaLabel: "Zoom In" }));
    panel.appendChild(createIconButton({ icon: "zoom-out", ariaLabel: "Zoom Out" }));
    panel.appendChild(createIconButton({ icon: "recenter", ariaLabel: "Reset View" }));
    panel.appendChild(createIconButton({ icon: "pause", ariaLabel: "Pause", variant: "solid" }));
    return panel;
  },
};

export const SegmentedControls: StoryObj = {
  render: () => {
    const wrap = createPanel(false);
    wrap.style.padding = "18px";
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "12px";
    wrap.style.maxWidth = "400px";

    wrap.appendChild(
      createSegmentedControl({
        ariaLabel: "Time mode",
        value: "replay",
        items: [
          { value: "live", label: "Live", icon: "live" },
          { value: "replay", label: "6h Timelapse", icon: "timelapse" },
        ],
      })
    );

    wrap.appendChild(
      createSegmentedControl({
        ariaLabel: "Theme mode",
        value: "night",
        fullWidth: true,
        items: [
          { value: "auto", icon: "theme-auto", ariaLabel: "Auto" },
          { value: "day", icon: "sun", ariaLabel: "Day" },
          { value: "dusk", icon: "sunset", ariaLabel: "Dusk" },
          { value: "night", icon: "moon", ariaLabel: "Night" },
        ],
      })
    );

    wrap.appendChild(
      createSegmentedControl({
        ariaLabel: "Scenes with disabled option",
        value: "busan-north-port",
        fullWidth: true,
        items: [
          { value: "busan-north-port", label: "North Port", icon: "harbor" },
          { value: "busan-new-port", label: "New Port", icon: "harbor" },
          { value: "seoul-station", label: "Seoul Stn (Soon)", disabled: true },
        ],
      })
    );

    return wrap;
  },
};

export const StatusBadges: StoryObj = {
  render: () => {
    const panel = createPanel(false);
    panel.style.padding = "18px";
    panel.style.display = "flex";
    panel.style.flexWrap = "wrap";
    panel.style.gap = "10px";

    panel.appendChild(createStatusBadge({ variant: "live", label: "LIVE AIS" }));
    panel.appendChild(createStatusBadge({ variant: "replay", label: "REPLAY" }));
    panel.appendChild(createStatusBadge({ variant: "stale", label: "SAMPLE REPLAY" }));
    panel.appendChild(createStatusBadge({ variant: "offline", label: "OFFLINE" }));
    return panel;
  },
};

export const ScrubberTimeline: StoryObj = {
  render: () => {
    const panel = createPanel(false);
    panel.style.padding = "18px";
    panel.style.maxWidth = "440px";
    panel.style.display = "flex";
    panel.style.alignItems = "center";
    panel.style.gap = "12px";

    const readout = document.createElement("span");
    readout.className = "ld-mono";
    readout.style.fontSize = "12px";
    readout.textContent = "38%";

    const scrubber = createScrubber({
      progress: 0.38,
      ariaLabel: "6-hour timelapse scrubber",
      ticks: 7,
      onInput: (p) => {
        readout.textContent = `${Math.round(p * 100)}%`;
      },
    });

    panel.appendChild(scrubber.el);
    panel.appendChild(readout);
    return panel;
  },
};

export const StatsAndDataRows: StoryObj = {
  render: () => {
    const panel = createPanel(false);
    panel.style.padding = "16px";
    panel.style.maxWidth = "340px";
    panel.style.display = "flex";
    panel.style.flexDirection = "column";
    panel.style.gap = "12px";

    const statGrid = document.createElement("div");
    statGrid.className = "ld-stat-grid";
    statGrid.appendChild(createStatItem({ label: "Vessels", value: 36 }));
    statGrid.appendChild(createStatItem({ label: "Underway", value: 11 }));
    statGrid.appendChild(createStatItem({ label: "Moored", value: 25 }));
    panel.appendChild(statGrid);

    const dataGrid = document.createElement("div");
    dataGrid.className = "ld-vessel-card__grid";
    dataGrid.appendChild(
      createDataRow({ term: "Speed", value: "14.2 kt", icon: "underway", mono: true })
    );
    dataGrid.appendChild(
      createDataRow({ term: "Size", value: "299m × 48m", icon: "ruler", mono: true })
    );
    dataGrid.appendChild(
      createDataRow({ term: "Heading", value: "042° / 044°", icon: "heading", mono: true })
    );
    dataGrid.appendChild(
      createDataRow({ term: "Destination", value: "KR PUS NEW PORT", icon: "destination" })
    );
    panel.appendChild(dataGrid);

    return panel;
  },
};
