import { createIconElement, shipCategoryIcon, type IconName } from "./icons";
import { createButton, createIconButton, createSegmentedControl } from "./primitives";
import type { Locale, ShipCategory, ThemeMode } from "../types/diorama";
import type {
  FpsLimit,
  RenderPresetId,
  RenderSettings,
  ResolvedRenderConfig,
  ResolutionCap,
  TrafficDensity,
} from "../core/render-settings";

export interface ModalShellProps {
  title: string;
  closeLabel: string;
  body: HTMLElement;
  onClose?: () => void;
}

export function createModalShell(props: ModalShellProps): HTMLDivElement {
  const scrim = document.createElement("div");
  scrim.className = "ld-modal-scrim";
  scrim.setAttribute("role", "dialog");
  scrim.setAttribute("aria-modal", "true");
  scrim.setAttribute("aria-label", props.title);

  const dialog = document.createElement("div");
  dialog.className = "ld-modal-dialog";

  const header = document.createElement("div");
  header.className = "ld-modal-dialog__header";

  const heading = document.createElement("h2");
  heading.className = "ld-title";
  heading.textContent = props.title;
  header.appendChild(heading);

  header.appendChild(
    createIconButton({
      icon: "close",
      ariaLabel: props.closeLabel,
      variant: "ghost",
      onClick: props.onClose,
    })
  );
  dialog.appendChild(header);

  const bodyWrap = document.createElement("div");
  bodyWrap.className = "ld-modal-dialog__body";
  bodyWrap.appendChild(props.body);
  dialog.appendChild(bodyWrap);

  scrim.appendChild(dialog);
  scrim.addEventListener("click", (e) => {
    if (e.target === scrim) props.onClose?.();
  });

  return scrim;
}

export interface CollectionVesselTile {
  id: string;
  name: string;
  category: ShipCategory;
  categoryLabel: string;
  flag: string;
  lengthM: number;
  maxSog: number;
  /** Optional override icon for non-maritime domains (aviation, rail, bus). */
  icon?: IconName;
  /** Optional formatted telemetry summary for non-maritime domains. */
  metaText?: string;
}

export interface CollectionModalProps {
  title: string;
  subtitle: string;
  emptyText: string;
  closeLabel: string;
  activeFilter: string;
  filters: ReadonlyArray<{ value: string; label: string }>;
  vessels: readonly CollectionVesselTile[];
  onFilterChange?: (filter: string) => void;
  onSelectVessel?: (vesselId: string) => void;
  onClose?: () => void;
}

export function createCollectionModal(props: CollectionModalProps): HTMLDivElement {
  const body = document.createElement("div");
  body.style.display = "flex";
  body.style.flexDirection = "column";
  body.style.gap = "12px";

  const sub = document.createElement("div");
  sub.className = "ld-body-sm";
  sub.textContent = props.subtitle;
  body.appendChild(sub);

  const filterRow = document.createElement("div");
  filterRow.className = "ld-filter-row";
  for (const f of props.filters) {
    filterRow.appendChild(
      createButton({
        label: f.label,
        size: "sm",
        variant: f.value === props.activeFilter ? "solid" : "subtle",
        active: f.value === props.activeFilter,
        onClick: () => props.onFilterChange?.(f.value),
      })
    );
  }
  body.appendChild(filterRow);

  if (props.vessels.length === 0) {
    const empty = document.createElement("div");
    empty.className = "ld-about-note";
    empty.textContent = props.emptyText;
    body.appendChild(empty);
  } else {
    const grid = document.createElement("div");
    grid.className = "ld-collection-grid";
    for (const v of props.vessels) {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "ld-vessel-tile";

      const top = document.createElement("div");
      top.className = "ld-vessel-tile__top";
      const nameSpan = document.createElement("span");
      nameSpan.textContent = v.name;
      top.appendChild(nameSpan);
      top.appendChild(createIconElement(v.icon ?? shipCategoryIcon(v.category), { size: "sm" }));
      tile.appendChild(top);

      const meta = document.createElement("div");
      meta.className = "ld-vessel-tile__meta";
      if (v.metaText) {
        meta.textContent = v.metaText;
      } else {
        const sizeStr = v.lengthM > 0 ? `${Math.round(v.lengthM)}m` : "--";
        const sogStr = v.maxSog > 0 ? `${v.maxSog.toFixed(1)}kt` : "0.0kt";
        meta.textContent = `${v.categoryLabel} · ${v.flag || "--"} · ${sizeStr} · ${sogStr}`;
      }
      tile.appendChild(meta);

      tile.addEventListener("click", () => props.onSelectVessel?.(v.id));
      grid.appendChild(tile);
    }
    body.appendChild(grid);
  }

  return createModalShell({
    title: props.title,
    closeLabel: props.closeLabel,
    body,
    onClose: props.onClose,
  });
}

export interface AboutModalProps {
  title: string;
  closeLabel: string;
  intro: string;
  dataTitle: string;
  credits: readonly string[];
  vtsNote: string;
  nextSceneNote: string;
  githubLabel: string;
  githubUrl: string;
  storybookLabel: string;
  storybookUrl: string;
  onClose?: () => void;
}

export function createAboutModal(props: AboutModalProps): HTMLDivElement {
  const body = document.createElement("div");
  body.style.display = "flex";
  body.style.flexDirection = "column";
  body.style.gap = "12px";

  const intro = document.createElement("p");
  intro.style.margin = "0";
  intro.textContent = props.intro;
  body.appendChild(intro);

  const h3 = document.createElement("h3");
  h3.className = "ld-title";
  h3.textContent = props.dataTitle;
  body.appendChild(h3);

  const ul = document.createElement("ul");
  ul.className = "ld-about-list";
  for (const item of props.credits) {
    const li = document.createElement("li");
    li.textContent = item;
    ul.appendChild(li);
  }
  body.appendChild(ul);

  const note = document.createElement("div");
  note.className = "ld-about-note";
  note.textContent = props.vtsNote;
  body.appendChild(note);

  const next = document.createElement("div");
  next.className = "ld-body-sm";
  next.textContent = props.nextSceneNote;
  body.appendChild(next);

  const links = document.createElement("div");
  links.className = "ld-about-links";

  const makeLink = (label: string, href: string, solid: boolean) => {
    const a = document.createElement("a");
    a.className = solid ? "ld-btn ld-btn--solid ld-link-btn" : "ld-btn ld-btn--subtle ld-link-btn";
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    const span = document.createElement("span");
    span.textContent = label;
    a.appendChild(span);
    a.appendChild(createIconElement("external-link", { size: "sm" }));
    return a;
  };

  links.appendChild(makeLink(props.githubLabel, props.githubUrl, true));
  links.appendChild(makeLink(props.storybookLabel, props.storybookUrl, false));
  body.appendChild(links);

  return createModalShell({
    title: props.title,
    closeLabel: props.closeLabel,
    body,
    onClose: props.onClose,
  });
}

export interface SettingsModalProps {
  title: string;
  closeLabel: string;
  locale: Locale;
  themeMode: ThemeMode;
  settings: RenderSettings;
  resolved: ResolvedRenderConfig;
  liveMeterText: string;
  autoHintText: string;
  labels: {
    localeAria: string;
    themeAria: string;
    themeAuto: string;
    themeDay: string;
    themeDusk: string;
    themeNight: string;
    presetLabel: string;
    presetAuto: string;
    presetLow: string;
    presetMedium: string;
    presetHigh: string;
    resolutionLabel: string;
    res1x: string;
    res15x: string;
    res2x: string;
    fpsLabel: string;
    fps30: string;
    fps60: string;
    fpsNative: string;
    shadowsLabel: string;
    trafficLabel: string;
    trafficOff: string;
    trafficReduced: string;
    trafficFull: string;
    ambientLabel: string;
    fpsOverlayLabel: string;
    on: string;
    off: string;
  };
  onLocaleChange?: (locale: Locale) => void;
  onThemeChange?: (mode: ThemeMode) => void;
  onPresetChange?: (preset: Exclude<RenderPresetId, "custom">) => void;
  onUpdateSettings?: (patch: Partial<Omit<RenderSettings, "preset">>) => void;
  onClose?: () => void;
}

export function createSettingsModal(props: SettingsModalProps): HTMLDivElement {
  const body = document.createElement("div");
  body.className = "ld-settings-body";

  // Live performance telemetry strip
  const meter = document.createElement("div");
  meter.className = "ld-settings-meter ld-mono";
  meter.appendChild(createIconElement("gauge", { size: "sm" }));
  const meterSpan = document.createElement("span");
  meterSpan.className = "ld-settings-meter__text";
  meterSpan.textContent = props.liveMeterText;
  meter.appendChild(meterSpan);
  body.appendChild(meter);

  const addRow = (labelText: string, control: HTMLElement, hintText?: string) => {
    const group = document.createElement("div");
    group.className = "ld-settings-group";
    const row = document.createElement("div");
    row.className = "ld-settings-row";
    const lbl = document.createElement("span");
    lbl.className = "ld-settings-row__label";
    lbl.textContent = labelText;
    row.appendChild(lbl);
    row.appendChild(control);
    group.appendChild(row);
    if (hintText) {
      const hint = document.createElement("div");
      hint.className = "ld-settings-hint";
      hint.textContent = hintText;
      group.appendChild(hint);
    }
    body.appendChild(group);
  };

  // Quality Preset selector
  const activePreset = props.settings.preset === "custom" ? undefined : props.settings.preset;
  addRow(
    props.labels.presetLabel,
    createSegmentedControl<Exclude<RenderPresetId, "custom">>({
      ariaLabel: props.labels.presetLabel,
      value: (activePreset ?? "medium") as Exclude<RenderPresetId, "custom">,
      fullWidth: true,
      items: [
        { value: "auto", label: props.labels.presetAuto },
        { value: "low", label: props.labels.presetLow },
        { value: "medium", label: props.labels.presetMedium },
        { value: "high", label: props.labels.presetHigh },
      ],
      onChange: props.onPresetChange,
    }),
    props.settings.preset === "auto" ? props.autoHintText : undefined
  );
  // If preset is custom, clear active highlight on the 4 preset buttons so custom state is clear.
  if (props.settings.preset === "custom") {
    const seg = body.querySelector(".ld-settings-group .ld-segmented");
    seg?.querySelectorAll(".is-active").forEach((el) => {
      el.classList.remove("is-active");
      el.setAttribute("aria-pressed", "false");
    });
  }

  // Resolution Scale
  addRow(
    props.labels.resolutionLabel,
    createSegmentedControl<string>({
      ariaLabel: props.labels.resolutionLabel,
      value: String(props.resolved.resolutionCap),
      items: [
        { value: "1", label: props.labels.res1x },
        { value: "1.5", label: props.labels.res15x },
        { value: "2", label: props.labels.res2x },
      ],
      onChange: (v) =>
        props.onUpdateSettings?.({ resolutionCap: Number(v) as ResolutionCap }),
    })
  );

  // Frame Rate Cap
  addRow(
    props.labels.fpsLabel,
    createSegmentedControl<string>({
      ariaLabel: props.labels.fpsLabel,
      value: String(props.resolved.fpsLimit),
      items: [
        { value: "30", label: props.labels.fps30 },
        { value: "60", label: props.labels.fps60 },
        { value: "0", label: props.labels.fpsNative },
      ],
      onChange: (v) => props.onUpdateSettings?.({ fpsLimit: Number(v) as FpsLimit }),
    })
  );

  // Ambient Traffic Density
  const trafficValue: TrafficDensity =
    props.settings.preset === "auto"
      ? props.resolved.trafficScale === 0
        ? "off"
        : props.resolved.trafficScale < 0.8
          ? "reduced"
          : "full"
      : props.settings.trafficDensity;
  addRow(
    props.labels.trafficLabel,
    createSegmentedControl<TrafficDensity>({
      ariaLabel: props.labels.trafficLabel,
      value: trafficValue,
      items: [
        { value: "off", label: props.labels.trafficOff },
        { value: "reduced", label: props.labels.trafficReduced },
        { value: "full", label: props.labels.trafficFull },
      ],
      onChange: (v) => props.onUpdateSettings?.({ trafficDensity: v }),
    })
  );

  // Sun Shadows
  addRow(
    props.labels.shadowsLabel,
    createSegmentedControl<"on" | "off">({
      ariaLabel: props.labels.shadowsLabel,
      value: props.resolved.shadows ? "on" : "off",
      items: [
        { value: "off", label: props.labels.off },
        { value: "on", label: props.labels.on },
      ],
      onChange: (v) => props.onUpdateSettings?.({ shadows: v === "on" }),
    })
  );

  // Atmosphere & Ambient Effects
  addRow(
    props.labels.ambientLabel,
    createSegmentedControl<"on" | "off">({
      ariaLabel: props.labels.ambientLabel,
      value: props.resolved.ambientEffects ? "on" : "off",
      items: [
        { value: "off", label: props.labels.off },
        { value: "on", label: props.labels.on },
      ],
      onChange: (v) => props.onUpdateSettings?.({ ambientEffects: v === "on" }),
    })
  );

  // Live FPS Meter toggle
  addRow(
    props.labels.fpsOverlayLabel,
    createSegmentedControl<"on" | "off">({
      ariaLabel: props.labels.fpsOverlayLabel,
      value: props.settings.showFps ? "on" : "off",
      items: [
        { value: "off", label: props.labels.off },
        { value: "on", label: props.labels.on },
      ],
      onChange: (v) => props.onUpdateSettings?.({ showFps: v === "on" }),
    })
  );

  // Divider + Display section (helpful on mobile where ControlDock is compact)
  const divider = document.createElement("hr");
  divider.className = "ld-settings-divider";
  body.appendChild(divider);

  addRow(
    props.labels.localeAria,
    createSegmentedControl<Locale>({
      ariaLabel: props.labels.localeAria,
      value: props.locale,
      items: [
        { value: "en", label: "EN", icon: "globe" },
        { value: "ko", label: "한국어" },
      ],
      onChange: props.onLocaleChange,
    })
  );

  addRow(
    props.labels.themeAria,
    createSegmentedControl<ThemeMode>({
      ariaLabel: props.labels.themeAria,
      value: props.themeMode,
      items: [
        { value: "auto", icon: "theme-auto", ariaLabel: props.labels.themeAuto, title: props.labels.themeAuto },
        { value: "day", icon: "sun", ariaLabel: props.labels.themeDay, title: props.labels.themeDay },
        { value: "dusk", icon: "sunset", ariaLabel: props.labels.themeDusk, title: props.labels.themeDusk },
        { value: "night", icon: "moon", ariaLabel: props.labels.themeNight, title: props.labels.themeNight },
      ],
      onChange: props.onThemeChange,
    })
  );

  return createModalShell({
    title: props.title,
    closeLabel: props.closeLabel,
    body,
    onClose: props.onClose,
  });
}
