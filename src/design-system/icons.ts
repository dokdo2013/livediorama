/**
 * LiveDiorama Custom SVG Icon Set (Cartographic Diorama Instrument)
 * Spec: viewBox="0 0 24 24", live area 20x20, stroke="currentColor", stroke-width="1.5",
 * stroke-linecap="round", stroke-linejoin="round". Zero emojis.
 */

export type IconSize = "sm" | "md" | "lg";

const SIZE_PX: Record<IconSize, number> = {
  sm: 16,
  md: 20,
  lg: 24,
};

const ICON_PATHS = {
  // Brand — Isometric live diorama plinth with miniature hub and live telemetry dot
  "ld-mark":
    '<path d="M3.5 12.2L12 16.5l8.5-4.3"/><path d="M3.5 12.2v3.8L12 20.2l8.5-4.2v-3.8"/><path d="M12 16.5v3.7"/><path d="M3.5 12.2L12 8l8.5 4.2"/><path d="M9 11.4V7.6l3-1.6 3 1.6v3.8"/><circle cx="18.2" cy="5.5" r="1.6" fill="currentColor" stroke="none"/>',

  // Map Controls
  "zoom-in": '<path d="M12 6v12"/><path d="M6 12h12"/>',
  "zoom-out": '<path d="M6 12h12"/>',
  recenter:
    '<circle cx="12" cy="12" r="5"/><path d="M12 3v3"/><path d="M12 18v3"/><path d="M3 12h3"/><path d="M18 12h3"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  follow:
    '<circle cx="12" cy="12" r="7"/><path d="M12 8.5l2.8 6.5-2.8-1.6-2.8 1.6L12 8.5z"/>',
  unfollow:
    '<circle cx="12" cy="12" r="7"/><path d="M9.5 9.5l5 5"/><path d="M14.5 9.5l-5 5"/>',
  fullscreen:
    '<path d="M4 9V5a1 1 0 0 1 1-1h4"/><path d="M20 9V5a1 1 0 0 0-1-1h-4"/><path d="M4 15v4a1 1 0 0 0 1 1h4"/><path d="M20 15v4a1 1 0 0 1-1 1h-4"/>',
  "fullscreen-exit":
    '<path d="M9 4v4a1 1 0 0 1-1 1H4"/><path d="M15 4v4a1 1 0 0 0 1 1h4"/><path d="M9 20v-4a1 1 0 0 0-1-1H4"/><path d="M15 20v-4a1 1 0 0 1 1-1h4"/>',

  // Time Controls
  live: '<circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/><path d="M8.5 8.5a5 5 0 0 0 0 7"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M5.6 5.6a9 9 0 0 0 0 12.8"/><path d="M18.4 5.6a9 9 0 0 1 0 12.8"/>',
  timelapse:
    '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 8.8"/><path d="M4.5 4.8v4h4"/><path d="M12 8v4l2.8 1.8"/>',
  play: '<path d="M8 6.2l10 5.8-10 5.8V6.2z" fill="currentColor" stroke="currentColor"/>',
  pause:
    '<rect x="7" y="6" width="3.2" height="12" rx="1" fill="currentColor" stroke="none"/><rect x="13.8" y="6" width="3.2" height="12" rx="1" fill="currentColor" stroke="none"/>',
  speed: '<path d="M5 7l6 5-6 5V7z"/><path d="M13 7l6 5-6 5V7z"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5v4.8l3.2 1.8"/>',

  // Atmosphere / Theme
  "theme-auto":
    '<circle cx="12" cy="12" r="7.5"/><path d="M12 4.5v15"/><path d="M12 7.5a4.5 4.5 0 0 1 0 9V7.5z" fill="currentColor" stroke="none"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2.2"/><path d="M12 18.8V21"/><path d="M3 12h2.2"/><path d="M18.8 12H21"/><path d="M5.6 5.6l1.6 1.6"/><path d="M16.8 16.8l1.6 1.6"/><path d="M18.4 5.6l-1.6 1.6"/><path d="M7.2 16.8l-1.6 1.6"/>',
  sunset:
    '<path d="M4 17h16"/><path d="M7 17a5 5 0 0 1 10 0"/><path d="M12 6v3"/><path d="M6.4 9.2l1.8 1.8"/><path d="M17.6 9.2l-1.8 1.8"/><path d="M7 20h10"/>',
  moon: '<path d="M19.2 14.8A7.5 7.5 0 0 1 9.2 4.8a7.5 7.5 0 1 0 10 10z"/>',

  // Locale & Scene
  globe:
    '<circle cx="12" cy="12" r="8"/><path d="M4 12h16"/><path d="M12 4a12 12 0 0 1 0 16"/><path d="M12 4a12 12 0 0 0 0 16"/>',
  "scene-switch":
    '<path d="M7 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"/><path d="M7 10v4.5"/><path d="M17 15a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"/><path d="M17 15v4.5"/><path d="M4 19h16"/>',
  harbor:
    '<path d="M4 17h16"/><path d="M7 17V9l3-3h4l3 3v8"/><path d="M10 17v-4h4v4"/><path d="M4 20c2 1 4 1 6 0s4-1 6 0 4 1 4 0"/>',
  rail:
    '<rect x="6" y="4.5" width="12" height="11.5" rx="2.5"/><path d="M6 10.5h12"/><circle cx="9.2" cy="13.2" r="0.8" fill="currentColor" stroke="none"/><circle cx="14.8" cy="13.2" r="0.8" fill="currentColor" stroke="none"/><path d="M8.5 16L6.5 19.5"/><path d="M15.5 16l2 3.5"/><path d="M7.5 18.5h9"/>',
  aviation:
    '<path d="M12 3.5v16.5"/><path d="M4 13l8-4 8 4"/><path d="M8.5 19.5l3.5-2 3.5 2"/>',
  bus:
    '<rect x="4.5" y="5" width="15" height="12.5" rx="2.5"/><path d="M4.5 11.5h15"/><path d="M8.5 5v6.5"/><path d="M15.5 5v6.5"/><circle cx="8" cy="14.6" r="0.9" fill="currentColor" stroke="none"/><circle cx="16" cy="14.6" r="0.9" fill="currentColor" stroke="none"/><path d="M7 17.5v2"/><path d="M17 17.5v2"/>',
  snowflake:
    '<path d="M12 3.5v17"/><path d="M4.6 7.8l14.8 8.4"/><path d="M19.4 7.8L4.6 16.2"/><path d="M10 5.5l2 2 2-2"/><path d="M10 18.5l2-2 2 2"/><path d="M6.5 11l1.5-2.2-2.6-.5"/><path d="M17.5 13l-1.5 2.2 2.6.5"/>',
  "pine-tree":
    '<path d="M12 3.5l4.8 6.2h-2.2l3.4 5.3h-2.5l3 4.5H5.5l3-4.5H6l3.4-5.3H7.2L12 3.5z"/><path d="M12 19.5v2"/>',
  layers:
    '<path d="M12 4.5L4 8.5l8 4 8-4-8-4z"/><path d="M4 12.5l8 4 8-4"/><path d="M4 16.5l8 4 8-4"/>',
  "chevron-down": '<path d="M6.5 9.5L12 15l5.5-5.5"/>',
  "chevron-up": '<path d="M6.5 14.5L12 9l5.5 5.5"/>',
  "chevron-right": '<path d="M9.5 6.5L15 12l-5.5 5.5"/>',
  check: '<path d="M5.5 12.5l4.2 4.2L18.5 8"/>',
  sliders:
    '<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/><circle cx="9" cy="7" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="10" cy="17" r="2" fill="currentColor"/>',
  gauge:
    '<path d="M4.8 16.5a8 8 0 1 1 14.4 0"/><path d="M12 13l3.6-3.6"/><circle cx="12" cy="13" r="1.4" fill="currentColor" stroke="none"/>',

  // App Utilities
  "tv-mode":
    '<rect x="3.5" y="5" width="17" height="11.5" rx="2"/><path d="M9 20h6"/><path d="M12 16.5V20"/>',
  collection:
    '<circle cx="7.5" cy="14" r="3.5"/><circle cx="16.5" cy="14" r="3.5"/><path d="M11 13h2"/><path d="M5 11.5L7.5 6h2.2"/><path d="M19 11.5L16.5 6h-2.2"/>',
  info: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5"/><circle cx="12" cy="8" r="0.9" fill="currentColor" stroke="none"/>',
  close: '<path d="M7 7l10 10"/><path d="M17 7L7 17"/>',
  "external-link":
    '<path d="M14 5h5v5"/><path d="M19 5l-8.5 8.5"/><path d="M18 14v4a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 18V8.5A1.5 1.5 0 0 1 6.5 7h4"/>',
  filter: '<path d="M4 6h16l-6.2 7v5l-3.6-1.8V13L4 6z"/>',
  log: '<path d="M5 7h14"/><path d="M5 12h14"/><path d="M5 17h9"/>',

  // Vessel Categories (right-facing side silhouettes on 24px grid)
  "vessel-cargo":
    '<path d="M3 15l2 3h14l2-4.5H5.5L3 15z"/><rect x="7" y="10" width="4" height="3.5" rx="0.5"/><rect x="11.5" y="10" width="4" height="3.5" rx="0.5"/><path d="M5 13.5V8h2.5v5.5"/>',
  "vessel-tanker":
    '<path d="M3 15l2 3h14.5l1.5-4H4.5L3 15z"/><path d="M5 14V9.5h3V14"/><path d="M9.5 12h8.5"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="12" r="1" fill="currentColor" stroke="none"/>',
  "vessel-passenger":
    '<path d="M3 15.5l2 2.5h14l2-3.5H4.5L3 15.5z"/><path d="M6 14.5V9.5h11l1.5 5"/><path d="M9 9.5V7h3v2.5"/><path d="M8.5 12h7"/>',
  "vessel-tug":
    '<path d="M4 15.5l1.8 2.5h12.4l1.8-3.5H5L4 15.5z"/><path d="M8 14.5V9h5.5l1.5 5.5"/><path d="M10.5 9V6.5h2V9"/>',
  "vessel-fishing":
    '<path d="M3.5 15.5l2 2.5h13l2-3.5H5L3.5 15.5z"/><path d="M8 14.5v-4h4v4"/><path d="M12 10.5l4-3.5v7.5"/>',
  "vessel-other":
    '<path d="M3.5 15.5l2 2.5h13l2-3.5H5L3.5 15.5z"/><path d="M9 14.5V10h5l1.5 4.5"/>',

  // Vessel Telemetry & Status
  anchor:
    '<circle cx="12" cy="6.5" r="2"/><path d="M12 8.5V19"/><path d="M8.5 11.5h7"/><path d="M5.5 14a6.5 6.5 0 0 0 13 0"/>',
  underway:
    '<path d="M4 12c2-1.8 4-1.8 6 0s4 1.8 6 0 3.5-1.5 4 0"/><path d="M4 16.5c2-1.8 4-1.8 6 0s4 1.8 6 0 3.5-1.5 4 0"/><path d="M8 8l4-3 4 3"/>',
  heading:
    '<circle cx="12" cy="12" r="8"/><path d="M15.2 8.8l-1.8 5-4.6 1.4 1.8-5 4.6-1.4z"/>',
  ruler:
    '<path d="M4 9h16v6H4z"/><path d="M8 9v3"/><path d="M12 9v2"/><path d="M16 9v3"/>',
  destination: '<path d="M6 20V5"/><path d="M6 6h10l-2 3.5 2 3.5H6"/>',
  track:
    '<circle cx="6" cy="17" r="2"/><circle cx="18" cy="7" r="2"/><path d="M7.6 15.8c2.6-2 1.8-6.4 5-6.8 1.8-.2 2.6-.7 3.8-1.4"/>',
  id: '<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M7.5 10.5h4"/><path d="M7.5 14h8"/>',
  wind: '<path d="M4 9h10.5a2.5 2.5 0 1 0-2.5-2.5"/><path d="M4 13h14a2 2 0 1 1-2 2"/><path d="M4 17h7.5a2 2 0 1 1-2 2"/>',
  thermometer:
    '<path d="M14 14.2V6a2 2 0 0 0-4 0v8.2a3.5 3.5 0 1 0 4 0z"/><path d="M12 10v6"/>',
  "signal-lost":
    '<path d="M4 4l16 16"/><path d="M8.5 8.5a5 5 0 0 0 0 7"/><path d="M15.5 15.5a5 5 0 0 0 1.4-4.5"/><path d="M18.4 5.6a9 9 0 0 1 1.6 9.8"/>',
  spinner: '<path d="M12 4a8 8 0 1 0 8 8"/>',
} as const;

export type IconName = keyof typeof ICON_PATHS;

export const ICON_NAMES = Object.keys(ICON_PATHS) as IconName[];

export const ICON_GROUPS: ReadonlyArray<{ title: string; icons: IconName[] }> = [
  { title: "Brand", icons: ["ld-mark"] },
  {
    title: "Map Controls",
    icons: ["zoom-in", "zoom-out", "recenter", "follow", "unfollow", "fullscreen", "fullscreen-exit"],
  },
  {
    title: "Time & Replay",
    icons: ["live", "timelapse", "play", "pause", "speed", "clock"],
  },
  {
    title: "Atmosphere & Theme",
    icons: ["theme-auto", "sun", "sunset", "moon"],
  },
  {
    title: "Locale, Domains & Scene",
    icons: [
      "globe",
      "scene-switch",
      "harbor",
      "rail",
      "aviation",
      "bus",
      "snowflake",
      "pine-tree",
      "layers",
      "chevron-down",
      "chevron-up",
      "chevron-right",
      "check",
    ],
  },
  {
    title: "App Utilities",
    icons: ["tv-mode", "collection", "info", "close", "external-link", "filter", "log", "sliders", "gauge"],
  },
  {
    title: "Vessel Classes",
    icons: [
      "vessel-cargo",
      "vessel-tanker",
      "vessel-passenger",
      "vessel-tug",
      "vessel-fishing",
      "vessel-other",
    ],
  },
  {
    title: "Telemetry & Weather",
    icons: [
      "anchor",
      "underway",
      "heading",
      "ruler",
      "destination",
      "track",
      "id",
      "wind",
      "thermometer",
      "signal-lost",
      "spinner",
    ],
  },
];

export interface IconOptions {
  size?: IconSize | number;
  className?: string;
  label?: string;
}

export function iconSvg(name: IconName, options: IconOptions = {}): string {
  const px = typeof options.size === "number" ? options.size : SIZE_PX[options.size ?? "sm"];
  const cls = ["ld-icon", name === "spinner" ? "ld-icon-spin" : "", options.className ?? ""]
    .filter(Boolean)
    .join(" ");
  const aria = options.label
    ? `role="img" aria-label="${escapeAttr(options.label)}"`
    : 'aria-hidden="true"';

  return `<svg class="${cls}" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ${aria}>${ICON_PATHS[name]}</svg>`;
}

export function createIconElement(name: IconName, options: IconOptions = {}): SVGSVGElement {
  const wrapper = document.createElement("span");
  wrapper.innerHTML = iconSvg(name, options);
  return wrapper.firstElementChild as SVGSVGElement;
}

export function shipCategoryIcon(category: string): IconName {
  switch (category) {
    case "cargo":
      return "vessel-cargo";
    case "tanker":
      return "vessel-tanker";
    case "passenger":
      return "vessel-passenger";
    case "tug":
      return "vessel-tug";
    case "fishing":
      return "vessel-fishing";
    default:
      return "vessel-other";
  }
}

function escapeAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
