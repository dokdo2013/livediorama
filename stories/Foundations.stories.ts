import type { Meta, StoryObj } from "@storybook/html";
import {
  CONTRAST_VERIFICATION,
  MAP_PALETTE_HEX,
  RADIUS_TOKENS,
  SPACE_TOKENS,
  THEME_TOKENS,
  TYPOGRAPHY_SCALE,
} from "../src/design-system/tokens";
import { createIconElement, ICON_GROUPS, ICON_NAMES } from "../src/design-system/icons";
import { createPanel, createStatusBadge } from "../src/design-system/primitives";
import type { ThemeName } from "../src/types/diorama";

const meta: Meta = {
  title: "Foundations/Cartographic Diorama Instrument",
  tags: ["autodocs"],
};

export default meta;

export const ColorsAndContrast: StoryObj = {
  render: () => {
    const root = document.createElement("div");
    root.className = "sb-doc-grid";

    const intro = createPanel(false);
    intro.style.padding = "16px";
    intro.innerHTML = `<h2 class="ld-headline">Semantic Color Tokens (Day / Dusk / Night)</h2>
      <p class="ld-body-sm" style="margin:6px 0 0">Opaque Cartographic Diorama Instrument surfaces with WCAG AA/AAA verified foreground ratios across all 3 themes.</p>`;
    root.appendChild(intro);

    const themes: ThemeName[] = ["day", "dusk", "night"];
    const themeRow = document.createElement("div");
    themeRow.style.display = "grid";
    themeRow.style.gridTemplateColumns = "repeat(auto-fit, minmax(280px, 1fr))";
    themeRow.style.gap = "16px";

    for (const th of themes) {
      const card = document.createElement("div");
      card.dataset.theme = th;
      card.className = "ld-panel";
      card.style.padding = "16px";
      card.style.display = "flex";
      card.style.flexDirection = "column";
      card.style.gap = "8px";

      const h = document.createElement("h3");
      h.className = "ld-title";
      h.textContent = `${th.toUpperCase()} Palette`;
      card.appendChild(h);

      const tk = THEME_TOKENS[th];
      const entries: Array<[string, string]> = [
        ["surface.panel", tk.surfacePanel],
        ["surface.sunken", tk.surfaceSunken],
        ["border.subtle", tk.borderSubtle],
        ["border.strong", tk.borderStrong],
        ["text.primary", tk.textPrimary],
        ["text.secondary", tk.textSecondary],
        ["text.tertiary", tk.textTertiary],
        ["accent", tk.accent],
        ["accent.on", tk.accentOn],
        ["accent.soft", tk.accentSoft],
        ["status.live", tk.statusLive],
        ["status.replay", tk.statusReplay],
        ["status.danger", tk.statusDanger],
      ];

      for (const [name, hex] of entries) {
        const row = document.createElement("div");
        row.style.display = "flex";
        row.style.alignItems = "center";
        row.style.justifyContent = "space-between";
        row.style.gap = "8px";
        row.innerHTML = `<span style="display:inline-flex;align-items:center;gap:8px;font-size:12px;">
          <span style="width:18px;height:18px;border-radius:4px;background:${hex};border:1px solid var(--border-strong);display:inline-block;"></span>
          <span>${name}</span>
        </span><code class="ld-mono" style="font-size:11px;color:var(--text-secondary)">${hex}</code>`;
        card.appendChild(row);
      }

      themeRow.appendChild(card);
    }
    root.appendChild(themeRow);

    // Contrast table
    const tableCard = createPanel(false);
    tableCard.style.padding = "16px";
    const rowsHtml = CONTRAST_VERIFICATION.map(
      (c) =>
        `<tr><td style="padding:6px 8px;border-bottom:1px solid var(--border-subtle)">${c.label}</td>
         <td class="ld-mono" style="padding:6px 8px;border-bottom:1px solid var(--border-subtle)">${c.dayRatio}</td>
         <td class="ld-mono" style="padding:6px 8px;border-bottom:1px solid var(--border-subtle)">${c.duskRatio}</td>
         <td class="ld-mono" style="padding:6px 8px;border-bottom:1px solid var(--border-subtle)">${c.nightRatio}</td></tr>`
    ).join("");
    tableCard.innerHTML = `<h3 class="ld-title" style="margin-bottom:10px">WCAG Contrast Verification</h3>
      <table style="width:100%;border-collapse:collapse;font-size:12px;text-align:left;">
        <thead><tr>
          <th style="padding:6px 8px;border-bottom:1px solid var(--border-strong)">Pairing</th>
          <th style="padding:6px 8px;border-bottom:1px solid var(--border-strong)">Day</th>
          <th style="padding:6px 8px;border-bottom:1px solid var(--border-strong)">Dusk</th>
          <th style="padding:6px 8px;border-bottom:1px solid var(--border-strong)">Night</th>
        </tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>`;
    root.appendChild(tableCard);

    // Map Palette swatches
    const mapCard = createPanel(false);
    mapCard.style.padding = "16px";
    const mapGrid = document.createElement("div");
    mapGrid.className = "sb-swatch-grid";
    for (const [k, dayHex] of Object.entries(MAP_PALETTE_HEX.day)) {
      const duskHex = MAP_PALETTE_HEX.dusk[k as keyof typeof MAP_PALETTE_HEX.dusk];
      const nightHex = MAP_PALETTE_HEX.night[k as keyof typeof MAP_PALETTE_HEX.night];
      const item = document.createElement("div");
      item.style.padding = "8px";
      item.style.borderRadius = "8px";
      item.style.background = "var(--surface-sunken)";
      item.style.border = "1px solid var(--border-subtle)";
      item.innerHTML = `<div style="font-size:12px;font-weight:600;margin-bottom:6px">map.${k}</div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px">
          <div style="height:22px;border-radius:4px;background:${dayHex}" title="Day ${dayHex}"></div>
          <div style="height:22px;border-radius:4px;background:${duskHex}" title="Dusk ${duskHex}"></div>
          <div style="height:22px;border-radius:4px;background:${nightHex}" title="Night ${nightHex}"></div>
        </div>`;
      mapGrid.appendChild(item);
    }
    const mapTitle = document.createElement("h3");
    mapTitle.className = "ld-title";
    mapTitle.style.marginBottom = "10px";
    mapTitle.textContent = "Canvas Map Palette (Day / Dusk / Night)";
    mapCard.appendChild(mapTitle);
    mapCard.appendChild(mapGrid);
    root.appendChild(mapCard);

    return root;
  },
};

export const Typography: StoryObj = {
  render: () => {
    const card = createPanel(false);
    card.style.padding = "20px";
    card.style.display = "flex";
    card.style.flexDirection = "column";
    card.style.gap = "14px";

    const header = document.createElement("h2");
    header.className = "ld-headline";
    header.textContent = "Typography Scale (IBM Plex Sans / KR / Mono)";
    card.appendChild(header);

    for (const t of TYPOGRAPHY_SCALE) {
      const row = document.createElement("div");
      row.style.display = "grid";
      row.style.gridTemplateColumns = "140px 1fr";
      row.style.gap = "16px";
      row.style.alignItems = "baseline";
      row.style.paddingBottom = "10px";
      row.style.borderBottom = "1px solid var(--border-subtle)";

      const metaCol = document.createElement("div");
      metaCol.innerHTML = `<div class="ld-mono" style="font-size:12px;font-weight:600">${t.token}</div>
        <div class="ld-label-sm ld-mono">${t.sizePx}/${t.lineHeightPx} · w${t.weight}</div>`;

      const sampleCol = document.createElement("div");
      const sample = document.createElement("div");
      sample.style.fontSize = `${t.sizePx}px`;
      sample.style.lineHeight = `${t.lineHeightPx}px`;
      sample.style.fontWeight = t.weight.split(" ")[0];
      if (t.family === "mono") sample.className = "ld-mono";
      sample.textContent =
        t.family === "mono"
          ? "19:42:18 KST · 14.6 kt · FL320 · Gleis 11"
          : "LiveDiorama Global Hubs · 인천공항 · 취리히 중앙역 · 로테르담항";

      const usage = document.createElement("div");
      usage.className = "ld-body-sm";
      usage.textContent = t.usage;

      sampleCol.appendChild(sample);
      sampleCol.appendChild(usage);
      row.appendChild(metaCol);
      row.appendChild(sampleCol);
      card.appendChild(row);
    }

    return card;
  },
};

export const Iconography: StoryObj = {
  render: () => {
    const root = document.createElement("div");
    root.className = "sb-doc-grid";

    const header = createPanel(false);
    header.style.padding = "16px";
    header.innerHTML = `<h2 class="ld-headline">Custom SVG Icon Set (${ICON_NAMES.length} icons, 0 emojis)</h2>
      <p class="ld-body-sm" style="margin:6px 0 0">Unified 24x24 viewBox, 1.5px stroke, round linecap & linejoin. Shown at 20px default size.</p>`;
    root.appendChild(header);

    for (const group of ICON_GROUPS) {
      const section = createPanel(false);
      section.style.padding = "16px";

      const h3 = document.createElement("h3");
      h3.className = "ld-title";
      h3.style.marginBottom = "12px";
      h3.textContent = `${group.title} (${group.icons.length})`;
      section.appendChild(h3);

      const grid = document.createElement("div");
      grid.className = "sb-icon-grid";
      for (const name of group.icons) {
        const tile = document.createElement("div");
        tile.className = "sb-icon-tile";
        tile.appendChild(createIconElement(name, { size: "md" }));
        const code = document.createElement("code");
        code.textContent = name;
        tile.appendChild(code);
        grid.appendChild(tile);
      }
      section.appendChild(grid);
      root.appendChild(section);
    }

    return root;
  },
};

export const SpacingAndRadius: StoryObj = {
  render: () => {
    const card = createPanel(false);
    card.style.padding = "20px";
    card.style.display = "flex";
    card.style.flexDirection = "column";
    card.style.gap = "16px";

    const h2 = document.createElement("h2");
    h2.className = "ld-headline";
    h2.textContent = "Spacing (4pt Scale) & Radii";
    card.appendChild(h2);

    for (const [k, px] of Object.entries(SPACE_TOKENS)) {
      const row = document.createElement("div");
      row.style.display = "flex";
      row.style.alignItems = "center";
      row.style.gap = "12px";
      row.innerHTML = `<code class="ld-mono" style="width:90px">space.${k} (${px}px)</code>
        <div style="height:12px;width:${px * 4}px;background:var(--accent);border-radius:3px"></div>`;
      card.appendChild(row);
    }

    const radRow = document.createElement("div");
    radRow.style.display = "flex";
    radRow.style.flexWrap = "wrap";
    radRow.style.gap = "12px";
    for (const [k, px] of Object.entries(RADIUS_TOKENS)) {
      const box = document.createElement("div");
      box.style.padding = "10px 14px";
      box.style.background = "var(--surface-sunken)";
      box.style.border = "1px solid var(--border-strong)";
      box.style.borderRadius = `${px}px`;
      box.className = "ld-mono";
      box.style.fontSize = "12px";
      box.textContent = `radius.${k} (${px}px)`;
      radRow.appendChild(box);
    }
    card.appendChild(radRow);

    const badgeNote = document.createElement("div");
    badgeNote.style.display = "flex";
    badgeNote.style.alignItems = "center";
    badgeNote.style.gap = "8px";
    badgeNote.appendChild(createStatusBadge({ variant: "live", label: "LIVE AIS" }));
    const txt = document.createElement("span");
    txt.className = "ld-body-sm";
    txt.textContent = "radius.full (999px) is reserved strictly for StatusBadge and Scrubber handle.";
    badgeNote.appendChild(txt);
    card.appendChild(badgeNote);

    return card;
  },
};
