import type { Meta, StoryObj } from "@storybook/html";
import { SCENE_LIGHTS, SCENE_LIGHT_RULES, sceneOverlay } from "../src/design-system/scene-tokens";
import { URBAN_DEMAND, trafficDemand } from "../src/core/traffic-demand";
import { REGION_STYLES } from "../src/regions";
import { createPanel } from "../src/design-system/primitives";

const meta: Meta = {
  title: "Foundations/Scene Tokens",
  tags: ["autodocs"],
};

export default meta;

function heading(text: string): HTMLElement {
  const h = document.createElement("h3");
  h.textContent = text;
  h.style.margin = "0 0 12px";
  return h;
}

function swatch(name: string, color: string, dark = false): HTMLElement {
  const row = document.createElement("div");
  row.style.cssText = "display:flex;align-items:center;gap:10px;margin:6px 0;font:12px 'IBM Plex Mono',monospace";
  const chip = document.createElement("span");
  chip.style.cssText = `width:36px;height:22px;border-radius:4px;border:1px solid rgba(128,128,128,.5);background:${dark ? "#0e1826" : "transparent"};display:inline-flex;align-items:center;justify-content:center`;
  const dot = document.createElement("span");
  dot.style.cssText = `width:${dark ? 10 : 34}px;height:${dark ? 10 : 20}px;border-radius:${dark ? "50%" : "3px"};background:${color};box-shadow:${dark ? `0 0 8px 3px ${color}` : "none"}`;
  chip.appendChild(dot);
  const label = document.createElement("span");
  label.textContent = `${name}  ${color}`;
  row.append(chip, label);
  return row;
}

export const Lights: StoryObj = {
  render: () => {
    const panel = createPanel(false);
    panel.style.padding = "16px";
    panel.appendChild(heading("SCENE_LIGHTS"));
    for (const [name, color] of Object.entries(SCENE_LIGHTS)) panel.appendChild(swatch(name, color, true));
    panel.appendChild(heading("SCENE_LIGHT_RULES"));
    const pre = document.createElement("pre");
    pre.style.font = "12px 'IBM Plex Mono', monospace";
    pre.textContent = JSON.stringify(SCENE_LIGHT_RULES, null, 2);
    panel.appendChild(pre);
    return panel;
  },
};

export const CanvasOverlay: StoryObj = {
  render: () => {
    const root = document.createElement("div");
    root.style.cssText = "display:flex;gap:16px;flex-wrap:wrap";
    for (const [night, dusk] of [
      [0, 0],
      [0.42, 0.85],
      [0.92, 0.1],
    ]) {
      const ui = sceneOverlay(night, dusk);
      const card = document.createElement("div");
      card.style.cssText = `padding:10px 14px;border-radius:6px;border:1.2px solid ${ui.accent};background:${ui.panel};min-width:200px`;
      const title = document.createElement("div");
      title.textContent = `Callout · ${ui.theme}`;
      title.style.cssText = `font:600 12px 'IBM Plex Sans',sans-serif;color:${ui.textPrimary}`;
      const detail = document.createElement("div");
      detail.textContent = "48 m · 14F · OpenStreetMap";
      detail.style.cssText = `font:400 11px 'IBM Plex Sans',sans-serif;color:${ui.textSecondary}`;
      card.append(title, detail);
      root.appendChild(card);
    }
    return root;
  },
};

export const TrafficDemandCurve: StoryObj = {
  render: () => {
    const panel = createPanel(false);
    panel.style.padding = "16px";
    panel.appendChild(heading("Traffic demand by local hour (share of peak)"));
    const monday = Date.UTC(2026, 11, 7);
    for (const [label, pick] of [
      ["Cars, weekday", (h: number) => trafficDemand(monday + h * 3600_000, 0).cars],
      ["Cars, weekend", (h: number) => trafficDemand(monday - 86400_000 + h * 3600_000, 0).cars],
      ["Freight, weekday", (h: number) => trafficDemand(monday + h * 3600_000, 0).freight],
      ["Buses, Seoul pack", (h: number) => trafficDemand(monday + h * 3600_000, 0, REGION_STYLES["kr-seoul"].demand).buses],
    ] as Array<[string, (h: number) => number]>) {
      const caption = document.createElement("div");
      caption.textContent = label;
      caption.style.cssText = "font:600 12px 'IBM Plex Sans',sans-serif;margin:10px 0 4px";
      const bars = document.createElement("div");
      bars.style.cssText = "display:flex;align-items:flex-end;gap:3px;height:70px";
      for (let h = 0; h < 24; h++) {
        const bar = document.createElement("div");
        bar.title = `${h}:00  ${pick(h).toFixed(2)}`;
        bar.style.cssText = `width:14px;height:${Math.round(pick(h) * 70)}px;background:var(--accent);border-radius:2px 2px 0 0`;
        bars.appendChild(bar);
      }
      panel.append(caption, bars);
    }
    const note = document.createElement("p");
    note.style.cssText = "font:12px 'IBM Plex Sans',sans-serif;color:var(--text-secondary)";
    note.textContent = `Stylised typical shape, not measurements. Peak hour index: ${URBAN_DEMAND.weekday.indexOf(1)}.`;
    panel.appendChild(note);
    return panel;
  },
};
