import {
  createIconElement,
  shipCategoryIcon,
  type IconName,
} from "./icons";
import {
  createButton,
  createDataRow,
  createIconButton,
  createPanel,
  createScrubber,
  createSegmentedControl,
  createStatItem,
  createStatusBadge,
  type ScrubberHandle,
  type StatusBadgeVariant,
} from "./primitives";
import type {
  CatalogSceneId,
  DioramaDomain,
  Locale,
  ReplaySpeed,
  SceneId,
  SceneStatus,
  ShipCategory,
  ThemeMode,
} from "../types/diorama";

/* -------------------------------------------------------------------------- */
/* SceneSwitcher                                                              */
/* -------------------------------------------------------------------------- */

export interface SceneOption {
  id: SceneId;
  label: string;
  code: string;
  domain?: DioramaDomain;
  disabled?: boolean;
}

export interface SceneSwitcherProps {
  scenes: readonly SceneOption[];
  activeSceneId: SceneId;
  ariaLabel: string;
  domainFilter?: DioramaDomain | "all";
  domainLabels?: {
    all: string;
    maritime: string;
    rail: string;
    transit: string;
    aviation: string;
  };
  onDomainFilterChange?: (domain: DioramaDomain | "all") => void;
  onSelect?: (sceneId: SceneId) => void;
}

export function createSceneSwitcher(props: SceneSwitcherProps): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.className = "ld-scene-switcher";

  if (props.domainLabels && props.onDomainFilterChange) {
    const activeDom = props.domainFilter ?? "all";
    const filterBar = createSegmentedControl<DioramaDomain | "all">({
      items: [
        { value: "all", label: `${props.domainLabels.all} ${props.scenes.length}` },
        { value: "maritime", icon: domainIcon("maritime"), ariaLabel: props.domainLabels.maritime, title: props.domainLabels.maritime },
        { value: "rail", icon: domainIcon("rail"), ariaLabel: props.domainLabels.rail, title: props.domainLabels.rail },
        { value: "transit", icon: domainIcon("transit"), ariaLabel: props.domainLabels.transit, title: props.domainLabels.transit },
        { value: "aviation", icon: domainIcon("aviation"), ariaLabel: props.domainLabels.aviation, title: props.domainLabels.aviation },
      ],
      value: activeDom,
      ariaLabel: props.ariaLabel,
      fullWidth: true,
      onChange: props.onDomainFilterChange,
    });
    filterBar.classList.add("ld-scene-switcher__domains");
    wrap.appendChild(filterBar);
  }

  const visibleScenes =
    props.domainFilter && props.domainFilter !== "all"
      ? props.scenes.filter((s) => s.domain === props.domainFilter)
      : props.scenes;

  const seg = createSegmentedControl<SceneId>({
    items: visibleScenes.map((s) => ({
      value: s.id,
      label: s.label,
      icon: s.domain ? domainIcon(s.domain) : "harbor",
      disabled: s.disabled,
      title: `${s.label} (${s.code})`,
    })),
    value: props.activeSceneId,
    ariaLabel: props.ariaLabel,
    fullWidth: true,
    onChange: props.onSelect,
  });
  seg.classList.add("ld-scene-switcher__grid");

  wrap.appendChild(seg);
  return wrap;
}

/* -------------------------------------------------------------------------- */
/* ScenePanel                                                                 */
/* -------------------------------------------------------------------------- */

export interface LogRowView {
  id: string;
  time: string;
  text: string;
  vesselId?: string | null;
}

export interface ScenePanelProps {
  brand: string;
  sceneTitle: string;
  sceneCode: string;
  scenes: readonly SceneOption[];
  activeSceneId: SceneId;
  sceneSwitcherAriaLabel: string;
  domainFilter?: DioramaDomain | "all";
  domainLabels?: {
    all: string;
    maritime: string;
    rail: string;
    transit: string;
    aviation: string;
  };
  clockText: string;
  weatherText: string;
  stats: {
    vesselsLabel: string;
    vesselsCount: number;
    underwayLabel: string;
    underwayCount: number;
    mooredLabel: string;
    mooredCount: number;
  };
  /** Where each drawn layer comes from (live feed, official timetable, recorded, simulated). */
  provenance?: readonly ProvenanceRowView[];
  actions: {
    worldAtlasLabel?: string;
    tvLabel: string;
    tvActive: boolean;
    collectionLabel: string;
    collectionCount: number;
    aboutAriaLabel: string;
  };
  log: {
    title: string;
    emptyText: string;
    items: readonly LogRowView[];
    open?: boolean;
  };
  collapsed?: boolean;
  collapseAriaLabel?: string;
  expandAriaLabel?: string;
  settingsAriaLabel?: string;
  onToggleCollapse?: () => void;
  onOpenSettings?: () => void;
  onSceneSelect?: (sceneId: SceneId) => void;
  onDomainFilterChange?: (domain: DioramaDomain | "all") => void;
  onOpenWorldAtlas?: () => void;
  onToggleTv?: () => void;
  onOpenCollection?: () => void;
  onOpenAbout?: () => void;
  onLogVesselClick?: (vesselId: string) => void;
}

export interface ProvenanceRowView {
  variant: StatusBadgeVariant;
  /** Short class label, e.g. "Live" or "Simulated (no live feed)" */
  label: string;
  /** What the row covers and where it comes from */
  detail: string;
}

/** Provenance list: one badge + one line per drawn layer, so live and simulated never blur. */
export function createProvenanceList(rows: readonly ProvenanceRowView[]): HTMLUListElement {
  const list = document.createElement("ul");
  list.className = "ld-provenance";
  for (const row of rows) {
    const li = document.createElement("li");
    li.className = "ld-provenance__row";
    li.appendChild(createStatusBadge({ variant: row.variant, label: row.label }));
    const detail = document.createElement("span");
    detail.className = "ld-provenance__detail";
    detail.textContent = row.detail;
    li.appendChild(detail);
    list.appendChild(li);
  }
  return list;
}

export function createScenePanel(props: ScenePanelProps): HTMLDivElement {
  const collapsed = Boolean(props.collapsed);
  const panel = createPanel(false, collapsed ? "ld-scene-panel is-collapsed" : "ld-scene-panel");

  if (collapsed && props.onToggleCollapse) {
    const compact = document.createElement("div");
    compact.className = "ld-scene-panel__compact";

    const expandTrigger = document.createElement("button");
    expandTrigger.type = "button";
    expandTrigger.className = "ld-scene-panel__compact-main";
    expandTrigger.setAttribute("aria-expanded", "false");
    expandTrigger.setAttribute("aria-label", props.expandAriaLabel ?? props.sceneTitle);
    expandTrigger.appendChild(createIconElement("ld-mark", { size: "sm", className: "ld-brand__mark" }));

    const titleWrap = document.createElement("span");
    titleWrap.className = "ld-scene-panel__compact-text";
    const titleSpan = document.createElement("span");
    titleSpan.className = "ld-scene-panel__compact-title";
    titleSpan.textContent = props.sceneTitle;
    titleWrap.appendChild(titleSpan);
    const metaSpan = document.createElement("span");
    metaSpan.className = "ld-scene-panel__compact-meta ld-mono";
    metaSpan.textContent = `${props.weatherText} · ${props.stats.vesselsCount}`;
    titleWrap.appendChild(metaSpan);
    expandTrigger.appendChild(titleWrap);
    expandTrigger.addEventListener("click", () => props.onToggleCollapse?.());
    compact.appendChild(expandTrigger);

    const compactActions = document.createElement("div");
    compactActions.className = "ld-scene-panel__compact-actions";
    if (props.actions.worldAtlasLabel && props.onOpenWorldAtlas) {
      compactActions.appendChild(
        createIconButton({
          icon: "globe",
          ariaLabel: props.actions.worldAtlasLabel,
          variant: "ghost",
          onClick: props.onOpenWorldAtlas,
        })
      );
    }
    if (props.onOpenSettings) {
      compactActions.appendChild(
        createIconButton({
          icon: "sliders",
          ariaLabel: props.settingsAriaLabel ?? "Display & Performance",
          variant: "ghost",
          onClick: props.onOpenSettings,
        })
      );
    }
    compactActions.appendChild(
      createIconButton({
        icon: "chevron-down",
        ariaLabel: props.expandAriaLabel ?? "Expand panel",
        variant: "ghost",
        onClick: props.onToggleCollapse,
      })
    );
    compact.appendChild(compactActions);
    panel.appendChild(compact);
    return panel;
  }

  // Brand + UN/LOCODE + World Atlas + Collapse button
  const brandRow = document.createElement("div");
  brandRow.className = "ld-scene-panel__brand-row";

  const brand = document.createElement("div");
  brand.className = "ld-brand";
  brand.appendChild(createIconElement("ld-mark", { size: "sm", className: "ld-brand__mark" }));
  const brandText = document.createElement("span");
  brandText.textContent = props.brand;
  brand.appendChild(brandText);
  brandRow.appendChild(brand);

  const code = document.createElement("span");
  code.className = "ld-scene-code";
  code.textContent = props.sceneCode;
  const rightGroup = document.createElement("div");
  rightGroup.className = "ld-scene-panel__brand-actions";
  rightGroup.appendChild(code);
  if (props.actions.worldAtlasLabel && props.onOpenWorldAtlas) {
    rightGroup.appendChild(
      createButton({
        label: props.actions.worldAtlasLabel,
        icon: "globe",
        size: "sm",
        variant: "subtle",
        onClick: props.onOpenWorldAtlas,
      })
    );
  }
  if (props.onToggleCollapse) {
    const collapseBtn = createIconButton({
      icon: "chevron-up",
      ariaLabel: props.collapseAriaLabel ?? "Collapse panel",
      variant: "ghost",
      onClick: props.onToggleCollapse,
    });
    collapseBtn.classList.add("ld-scene-panel__collapse-btn");
    collapseBtn.setAttribute("aria-expanded", "true");
    rightGroup.appendChild(collapseBtn);
  }
  brandRow.appendChild(rightGroup);

  panel.appendChild(brandRow);

  const body = document.createElement("div");
  body.className = "ld-scene-panel__body";

  // Scene headline + Scene Switcher
  const title = document.createElement("h1");
  title.className = "ld-headline";
  title.textContent = props.sceneTitle;
  body.appendChild(title);

  body.appendChild(
    createSceneSwitcher({
      scenes: props.scenes,
      activeSceneId: props.activeSceneId,
      ariaLabel: props.sceneSwitcherAriaLabel,
      domainFilter: props.domainFilter,
      domainLabels: props.domainLabels,
      onDomainFilterChange: props.onDomainFilterChange,
      onSelect: props.onSceneSelect,
    })
  );

  // Clock + Weather Meta Strip
  const meta = document.createElement("div");
  meta.className = "ld-scene-panel__meta";

  const clock = document.createElement("span");
  clock.className = "ld-meta-item ld-mono";
  clock.appendChild(createIconElement("clock", { size: 14 }));
  const clockSpan = document.createElement("span");
  clockSpan.textContent = props.clockText;
  clock.appendChild(clockSpan);
  meta.appendChild(clock);

  const weather = document.createElement("span");
  weather.className = "ld-meta-item ld-meta-item--secondary ld-mono";
  weather.appendChild(createIconElement("wind", { size: 14 }));
  const weatherSpan = document.createElement("span");
  weatherSpan.textContent = props.weatherText;
  weather.appendChild(weatherSpan);
  meta.appendChild(weather);

  body.appendChild(meta);

  // 3 KPI Stats
  const statsGrid = document.createElement("div");
  statsGrid.className = "ld-stat-grid";
  statsGrid.appendChild(
    createStatItem({ label: props.stats.vesselsLabel, value: props.stats.vesselsCount })
  );
  statsGrid.appendChild(
    createStatItem({ label: props.stats.underwayLabel, value: props.stats.underwayCount })
  );
  statsGrid.appendChild(
    createStatItem({ label: props.stats.mooredLabel, value: props.stats.mooredCount })
  );
  body.appendChild(statsGrid);

  if (props.provenance && props.provenance.length > 0) {
    body.appendChild(createProvenanceList(props.provenance));
  }

  // Action Row (TV Mode | Spotted | Info)
  const actions = document.createElement("div");
  actions.className = "ld-action-row";
  actions.appendChild(
    createButton({
      label: props.actions.tvLabel,
      icon: "tv-mode",
      size: "sm",
      variant: props.actions.tvActive ? "solid" : "subtle",
      active: props.actions.tvActive,
      onClick: props.onToggleTv,
    })
  );
  actions.appendChild(
    createButton({
      label: props.actions.collectionLabel,
      icon: "collection",
      count: props.actions.collectionCount,
      size: "sm",
      variant: "subtle",
      onClick: props.onOpenCollection,
    })
  );
  actions.appendChild(
    createIconButton({
      icon: "info",
      ariaLabel: props.actions.aboutAriaLabel,
      onClick: props.onOpenAbout,
    })
  );
  body.appendChild(actions);

  // Collapsible Harbor Activity Log
  const details = document.createElement("details");
  details.className = "ld-log-disclosure";
  if (props.log.open ?? true) details.open = true;

  const summary = document.createElement("summary");
  summary.className = "ld-log-disclosure__summary";
  const sumTitle = document.createElement("span");
  sumTitle.className = "ld-log-disclosure__title";
  sumTitle.appendChild(createIconElement("log", { size: 14 }));
  const sumText = document.createElement("span");
  sumText.textContent = props.log.title;
  sumTitle.appendChild(sumText);
  summary.appendChild(sumTitle);
  summary.appendChild(
    createIconElement("chevron-down", { size: 14, className: "ld-log-disclosure__chevron" })
  );
  details.appendChild(summary);

  const list = document.createElement("ul");
  list.className = "ld-log-list";
  if (props.log.items.length === 0) {
    const li = document.createElement("li");
    li.className = "ld-log-item";
    const t0 = document.createElement("span");
    t0.className = "ld-log-item__time";
    t0.textContent = "--:--";
    const msg = document.createElement("span");
    msg.textContent = props.log.emptyText;
    li.appendChild(t0);
    li.appendChild(msg);
    list.appendChild(li);
  } else {
    for (const item of props.log.items) {
      const li = document.createElement("li");
      li.className = item.vesselId ? "ld-log-item ld-log-item--interactive" : "ld-log-item";
      const tm = document.createElement("span");
      tm.className = "ld-log-item__time";
      tm.textContent = item.time;
      const msg = document.createElement("span");
      msg.textContent = item.text;
      li.appendChild(tm);
      li.appendChild(msg);
      if (item.vesselId && props.onLogVesselClick) {
        const vid = item.vesselId;
        li.addEventListener("click", () => props.onLogVesselClick?.(vid));
      }
      list.appendChild(li);
    }
  }
  details.appendChild(list);
  body.appendChild(details);
  panel.appendChild(body);

  return panel;
}

/* -------------------------------------------------------------------------- */
/* ControlDock (Aligned Right Stack: Locale | Theme | Map)                    */
/* -------------------------------------------------------------------------- */

export interface ControlDockProps {
  locale: Locale;
  themeMode: ThemeMode;
  settingsActive?: boolean;
  labels: {
    localeAria: string;
    themeAria: string;
    themeAuto: string;
    themeDay: string;
    themeDusk: string;
    themeNight: string;
    zoomIn: string;
    zoomOut: string;
    recenter: string;
    settings?: string;
  };
  onLocaleChange?: (locale: Locale) => void;
  onThemeChange?: (mode: ThemeMode) => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onRecenter?: () => void;
  onOpenSettings?: () => void;
}

export function createControlDock(props: ControlDockProps): HTMLDivElement {
  const dock = createPanel(false, "ld-control-dock");

  // 1. Locale Switch
  const localeSeg = createSegmentedControl<Locale>({
    items: [
      { value: "en", label: "EN", icon: "globe" },
      { value: "ko", label: "한국어" },
    ],
    value: props.locale,
    ariaLabel: props.labels.localeAria,
    fullWidth: true,
    onChange: props.onLocaleChange,
  });
  localeSeg.classList.add("ld-control-dock__desktop-row");
  dock.appendChild(localeSeg);

  // 2. Theme Switch (icon-led with clear tooltips & accessible labels)
  const themeSeg = createSegmentedControl<ThemeMode>({
    items: [
      {
        value: "auto",
        icon: "theme-auto",
        ariaLabel: props.labels.themeAuto,
        title: props.labels.themeAuto,
      },
      {
        value: "day",
        icon: "sun",
        ariaLabel: props.labels.themeDay,
        title: props.labels.themeDay,
      },
      {
        value: "dusk",
        icon: "sunset",
        ariaLabel: props.labels.themeDusk,
        title: props.labels.themeDusk,
      },
      {
        value: "night",
        icon: "moon",
        ariaLabel: props.labels.themeNight,
        title: props.labels.themeNight,
      },
    ],
    value: props.themeMode,
    ariaLabel: props.labels.themeAria,
    fullWidth: true,
    onChange: props.onThemeChange,
  });
  themeSeg.classList.add("ld-control-dock__desktop-row");
  dock.appendChild(themeSeg);

  // 3. Map & Performance Controls
  const mapGroup = document.createElement("div");
  mapGroup.className = props.onOpenSettings
    ? "ld-control-dock__map-group ld-control-dock__map-group--4"
    : "ld-control-dock__map-group";
  mapGroup.appendChild(
    createIconButton({
      icon: "zoom-in",
      ariaLabel: props.labels.zoomIn,
      onClick: props.onZoomIn,
    })
  );
  mapGroup.appendChild(
    createIconButton({
      icon: "zoom-out",
      ariaLabel: props.labels.zoomOut,
      onClick: props.onZoomOut,
    })
  );
  mapGroup.appendChild(
    createIconButton({
      icon: "recenter",
      ariaLabel: props.labels.recenter,
      onClick: props.onRecenter,
    })
  );
  if (props.onOpenSettings) {
    const settingsBtn = createIconButton({
      icon: "sliders",
      ariaLabel: props.labels.settings ?? "Display & Performance",
      onClick: props.onOpenSettings,
    });
    if (props.settingsActive) settingsBtn.classList.add("is-active");
    mapGroup.appendChild(settingsBtn);
  }
  dock.appendChild(mapGroup);

  return dock;
}

/* -------------------------------------------------------------------------- */
/* TimeBar (Single StatusBadge + Mode + Replay Transport + KST Readout)       */
/* -------------------------------------------------------------------------- */

export interface TimeBarProps {
  mode: "live" | "replay";
  badgeVariant: StatusBadgeVariant;
  badgeLabel: string;
  playing: boolean;
  progress: number;
  speed: ReplaySpeed;
  replayClockText: string;
  labels: {
    modeAria: string;
    live: string;
    replay: string;
    play: string;
    pause: string;
    scrubberAria: string;
    speedAria: string;
  };
  onModeChange?: (mode: "live" | "replay") => void;
  onTogglePlay?: () => void;
  onSeek?: (progress: number) => void;
  onSpeedChange?: (speed: ReplaySpeed) => void;
}

export interface TimeBarHandle {
  el: HTMLDivElement;
  scrubber: ScrubberHandle | null;
  clockEl: HTMLSpanElement | null;
}

export function createTimeBar(props: TimeBarProps): TimeBarHandle {
  const bar = createPanel(false, "ld-timebar");

  // Single unified status badge (eliminates top-left duplication)
  bar.appendChild(
    createStatusBadge({
      variant: props.badgeVariant,
      label: props.badgeLabel,
    })
  );

  // Live / 6h Timelapse mode switch
  bar.appendChild(
    createSegmentedControl<"live" | "replay">({
      items: [
        { value: "live", label: props.labels.live, icon: "live" },
        { value: "replay", label: props.labels.replay, icon: "timelapse" },
      ],
      value: props.mode,
      ariaLabel: props.labels.modeAria,
      onChange: props.onModeChange,
    })
  );

  let scrubber: ScrubberHandle | null = null;
  let clockEl: HTMLSpanElement | null = null;

  if (props.mode === "replay") {
    const transport = document.createElement("div");
    transport.className = "ld-timebar__transport";

    transport.appendChild(
      createIconButton({
        icon: props.playing ? "pause" : "play",
        ariaLabel: props.playing ? props.labels.pause : props.labels.play,
        onClick: props.onTogglePlay,
      })
    );

    scrubber = createScrubber({
      progress: props.progress,
      ariaLabel: props.labels.scrubberAria,
      ticks: 7,
      onInput: props.onSeek,
    });
    transport.appendChild(scrubber.el);

    const clockWrap = document.createElement("div");
    clockWrap.className = "ld-timebar__clock";
    clockWrap.appendChild(createIconElement("clock", { size: 13 }));
    clockEl = document.createElement("span");
    clockEl.textContent = props.replayClockText;
    clockWrap.appendChild(clockEl);
    transport.appendChild(clockWrap);

    const selectWrap = document.createElement("div");
    selectWrap.className = "ld-select-wrap";
    const select = document.createElement("select");
    select.className = "ld-select";
    select.setAttribute("aria-label", props.labels.speedAria);
    for (const sp of [60, 180, 360] as const) {
      const opt = document.createElement("option");
      opt.value = String(sp);
      opt.textContent = `${sp}x`;
      if (sp === props.speed) opt.selected = true;
      select.appendChild(opt);
    }
    select.addEventListener("change", () => {
      const v = Number(select.value);
      if (v === 60 || v === 180 || v === 360) {
        props.onSpeedChange?.(v);
      }
    });
    selectWrap.appendChild(select);
    selectWrap.appendChild(
      createIconElement("chevron-down", { size: 13, className: "ld-select-wrap__chevron" })
    );
    transport.appendChild(selectWrap);

    bar.appendChild(transport);
  }

  return { el: bar, scrubber, clockEl };
}

/* -------------------------------------------------------------------------- */
/* EntityInspectorCard (Shared Multi-Domain Telemetry Card) & VesselCard      */
/* -------------------------------------------------------------------------- */

export interface EntityInspectorField {
  term: string;
  value: string;
  icon: IconName;
  mono?: boolean;
}

export interface EntityInspectorCardProps {
  name: string;
  subtitle: string;
  icon: IconName;
  /** Provenance badge under the subtitle (live / official timetable / recorded / simulated). */
  source?: { variant: StatusBadgeVariant; label: string };
  fields: readonly EntityInspectorField[];
  following: boolean;
  labels: {
    follow: string;
    following: string;
    close: string;
  };
  onToggleFollow?: () => void;
  onClose?: () => void;
}

export function createEntityInspectorCard(props: EntityInspectorCardProps): HTMLDivElement {
  const card = createPanel(true, "ld-vessel-card");

  const header = document.createElement("div");
  header.className = "ld-vessel-card__header";

  const ident = document.createElement("div");
  ident.className = "ld-vessel-card__ident";

  const iconBox = document.createElement("div");
  iconBox.className = "ld-vessel-card__icon-box";
  iconBox.appendChild(createIconElement(props.icon, { size: "md" }));
  ident.appendChild(iconBox);

  const textCol = document.createElement("div");
  textCol.style.minWidth = "0";
  const h2 = document.createElement("h2");
  h2.className = "ld-vessel-card__name";
  h2.textContent = props.name;
  h2.title = props.name;
  const sub = document.createElement("div");
  sub.className = "ld-vessel-card__sub";
  sub.textContent = props.subtitle;
  textCol.appendChild(h2);
  textCol.appendChild(sub);
  if (props.source) {
    const badgeRow = document.createElement("div");
    badgeRow.className = "ld-vessel-card__source";
    badgeRow.appendChild(createStatusBadge(props.source));
    textCol.appendChild(badgeRow);
  }
  ident.appendChild(textCol);

  header.appendChild(ident);
  header.appendChild(
    createIconButton({
      icon: "close",
      ariaLabel: props.labels.close,
      variant: "ghost",
      onClick: props.onClose,
    })
  );
  card.appendChild(header);

  const grid = document.createElement("div");
  grid.className = "ld-vessel-card__grid";
  for (const field of props.fields) {
    grid.appendChild(
      createDataRow({
        term: field.term,
        value: field.value,
        icon: field.icon,
        mono: field.mono,
      })
    );
  }
  card.appendChild(grid);

  const footer = document.createElement("div");
  footer.className = "ld-vessel-card__footer";
  footer.appendChild(
    createButton({
      label: props.following ? props.labels.following : props.labels.follow,
      icon: props.following ? "unfollow" : "follow",
      variant: props.following ? "solid" : "default",
      active: props.following,
      onClick: props.onToggleFollow,
    })
  );
  card.appendChild(footer);

  return card;
}

export interface VesselCardProps {
  name: string;
  category: ShipCategory;
  categoryLabel: string;
  flagAndMmsi: string;
  speedText: string;
  courseText: string;
  dimensionsText: string;
  destinationText: string;
  statusText: string;
  trackText: string;
  source?: { variant: StatusBadgeVariant; label: string };
  following: boolean;
  labels: {
    speed: string;
    course: string;
    dimensions: string;
    destination: string;
    status: string;
    track: string;
    follow: string;
    following: string;
    close: string;
  };
  onToggleFollow?: () => void;
  onClose?: () => void;
}

export function createVesselCard(props: VesselCardProps): HTMLDivElement {
  return createEntityInspectorCard({
    name: props.name,
    subtitle: `${props.categoryLabel} · ${props.flagAndMmsi}`,
    icon: shipCategoryIcon(props.category),
    source: props.source,
    fields: [
      { term: props.labels.speed, value: props.speedText, icon: "underway", mono: true },
      { term: props.labels.course, value: props.courseText, icon: "heading", mono: true },
      { term: props.labels.dimensions, value: props.dimensionsText, icon: "ruler", mono: true },
      { term: props.labels.destination, value: props.destinationText, icon: "destination" },
      { term: props.labels.status, value: props.statusText, icon: "anchor" },
      { term: props.labels.track, value: props.trackText, icon: "track", mono: true },
    ],
    following: props.following,
    labels: {
      follow: props.labels.follow,
      following: props.labels.following,
      close: props.labels.close,
    },
    onToggleFollow: props.onToggleFollow,
    onClose: props.onClose,
  });
}

/* -------------------------------------------------------------------------- */
/* MonitorOverlay (TV Mode Surface)                                           */
/* -------------------------------------------------------------------------- */

export interface MonitorOverlayProps {
  clockText: string;
  sceneTitle: string;
  sceneCode: string;
  badgeVariant: StatusBadgeVariant;
  badgeLabel: string;
  tickerText: string;
  stats: {
    vesselsLabel: string;
    vesselsCount: number;
    underwayLabel: string;
    underwayCount: number;
    mooredLabel: string;
    mooredCount: number;
  };
  labels: {
    exitTv: string;
    switchScene: string;
  };
  chromeIdle?: boolean;
  onExitTv?: () => void;
  onSwitchScene?: () => void;
}

export function createMonitorOverlay(props: MonitorOverlayProps): HTMLDivElement {
  const root = document.createElement("div");
  root.className = props.chromeIdle ? "ld-monitor-overlay is-chrome-idle" : "ld-monitor-overlay";

  // Top row: Display clock & scene | Auto-hiding minimal controls
  const top = document.createElement("div");
  top.className = "ld-monitor-overlay__top";

  const clockCard = createPanel(true, "ld-monitor-clock-card");
  const clock = document.createElement("div");
  clock.className = "ld-monitor-clock";
  clock.textContent = props.clockText;
  clockCard.appendChild(clock);

  const sceneRow = document.createElement("div");
  sceneRow.className = "ld-monitor-scene-row";
  sceneRow.appendChild(createIconElement("ld-mark", { size: "md", className: "ld-brand__mark" }));
  const sceneName = document.createElement("span");
  sceneName.className = "ld-headline";
  sceneName.textContent = props.sceneTitle;
  sceneRow.appendChild(sceneName);
  sceneRow.appendChild(
    createStatusBadge({ variant: props.badgeVariant, label: props.badgeLabel })
  );
  clockCard.appendChild(sceneRow);
  top.appendChild(clockCard);

  const controls = createPanel(true, "ld-monitor-controls");
  controls.appendChild(
    createButton({
      label: props.labels.switchScene,
      icon: "scene-switch",
      variant: "subtle",
      onClick: props.onSwitchScene,
    })
  );
  controls.appendChild(
    createButton({
      label: props.labels.exitTv,
      icon: "fullscreen-exit",
      variant: "solid",
      onClick: props.onExitTv,
    })
  );
  top.appendChild(controls);
  root.appendChild(top);

  // Bottom bar: 1-line event ticker + 3 KPIs
  const bottom = createPanel(true, "ld-monitor-bottom");
  const ticker = document.createElement("div");
  ticker.className = "ld-monitor-ticker";
  ticker.appendChild(createIconElement("log", { size: "md" }));
  const tickerSpan = document.createElement("span");
  tickerSpan.textContent = props.tickerText;
  ticker.appendChild(tickerSpan);
  bottom.appendChild(ticker);

  const kpis = document.createElement("div");
  kpis.className = "ld-monitor-kpis";
  const addKpi = (val: number, lbl: string) => {
    const item = document.createElement("div");
    item.className = "ld-monitor-kpi";
    const v = document.createElement("span");
    v.className = "ld-monitor-kpi__val";
    v.textContent = String(val);
    const l = document.createElement("span");
    l.className = "ld-label-sm";
    l.textContent = lbl;
    item.appendChild(v);
    item.appendChild(l);
    kpis.appendChild(item);
  };
  addKpi(props.stats.vesselsCount, props.stats.vesselsLabel);
  addKpi(props.stats.underwayCount, props.stats.underwayLabel);
  addKpi(props.stats.mooredCount, props.stats.mooredLabel);
  bottom.appendChild(kpis);
  root.appendChild(bottom);

  return root;
}

/* -------------------------------------------------------------------------- */
/* LoadingCover                                                               */
/* -------------------------------------------------------------------------- */

export interface LoadingCoverProps {
  title: string;
  subtitle: string;
  hidden?: boolean;
}

export function createLoadingCover(props: LoadingCoverProps): HTMLDivElement {
  const cover = document.createElement("div");
  cover.className = props.hidden ? "ld-loading is-hidden" : "ld-loading";

  const card = createPanel(true, "ld-loading__card");
  const mark = document.createElement("div");
  mark.className = "ld-loading__mark";
  mark.appendChild(createIconElement("ld-mark", { size: "lg" }));
  card.appendChild(mark);

  const h = document.createElement("div");
  h.className = "ld-title";
  h.textContent = props.title;
  card.appendChild(h);

  const sub = document.createElement("div");
  sub.className = "ld-body-sm";
  sub.textContent = props.subtitle;
  card.appendChild(sub);

  cover.appendChild(card);
  return cover;
}

/* -------------------------------------------------------------------------- */
/* MapLabel Specimen (for Storybook validation of canvas label styling)       */
/* -------------------------------------------------------------------------- */

export interface MapLabelSpecimenProps {
  text: string;
  speed?: string;
  selected?: boolean;
  icon?: IconName;
}

export function createMapLabelSpecimen(props: MapLabelSpecimenProps): HTMLSpanElement {
  const chip = document.createElement("span");
  chip.className = props.selected ? "ld-map-label ld-map-label--selected" : "ld-map-label";
  if (props.icon) {
    chip.appendChild(createIconElement(props.icon, { size: 12 }));
  }
  const label = document.createElement("span");
  label.textContent = props.speed ? `${props.text} · ${props.speed}` : props.text;
  chip.appendChild(label);
  return chip;
}

/* -------------------------------------------------------------------------- */
/* WorldAtlasPanel & CatalogSceneCard (Global Multi-Domain Explorer)          */
/* -------------------------------------------------------------------------- */

export function domainIcon(domain: DioramaDomain): IconName {
  if (domain === "rail") return "rail";
  if (domain === "aviation") return "aviation";
  if (domain === "transit") return "bus";
  return "harbor";
}

export interface WorldAtlasRegionOption {
  id: string;
  label: string;
}

export interface WorldAtlasSceneItem {
  id: CatalogSceneId;
  domain: DioramaDomain;
  status: SceneStatus;
  name: string;
  code: string;
  countryCode: string;
  summary: string;
}

export interface WorldAtlasPanelProps {
  brand: string;
  title: string;
  subtitle: string;
  backLabel: string;
  domainFilter: DioramaDomain | "all";
  selectedSceneId: CatalogSceneId | null;
  domainLabels: {
    aria: string;
    all: string;
    maritime: string;
    rail: string;
    transit?: string;
    aviation: string;
  };
  statusLabels: {
    live: string;
    blueprint: string;
  };
  regions?: readonly WorldAtlasRegionOption[];
  regionAriaLabel?: string;
  scenes: readonly WorldAtlasSceneItem[];
  collapsed?: boolean;
  collapseAriaLabel?: string;
  expandAriaLabel?: string;
  onToggleCollapse?: () => void;
  onBack?: () => void;
  onDomainFilterChange?: (domain: DioramaDomain | "all") => void;
  onSelectRegion?: (regionId: string) => void;
  onSelectScene?: (id: CatalogSceneId) => void;
}

export function createWorldAtlasPanel(props: WorldAtlasPanelProps): HTMLDivElement {
  const collapsed = Boolean(props.collapsed);
  const panel = createPanel(false, collapsed ? "ld-scene-panel is-collapsed" : "ld-scene-panel");

  if (collapsed && props.onToggleCollapse) {
    const compact = document.createElement("div");
    compact.className = "ld-scene-panel__compact";

    const expandTrigger = document.createElement("button");
    expandTrigger.type = "button";
    expandTrigger.className = "ld-scene-panel__compact-main";
    expandTrigger.setAttribute("aria-expanded", "false");
    expandTrigger.setAttribute("aria-label", props.expandAriaLabel ?? props.title);
    expandTrigger.appendChild(createIconElement("globe", { size: "sm", className: "ld-brand__mark" }));

    const titleWrap = document.createElement("span");
    titleWrap.className = "ld-scene-panel__compact-text";
    const titleSpan = document.createElement("span");
    titleSpan.className = "ld-scene-panel__compact-title";
    titleSpan.textContent = props.title;
    titleWrap.appendChild(titleSpan);
    const metaSpan = document.createElement("span");
    metaSpan.className = "ld-scene-panel__compact-meta ld-mono";
    metaSpan.textContent = `${props.scenes.length}`;
    titleWrap.appendChild(metaSpan);
    expandTrigger.appendChild(titleWrap);
    expandTrigger.addEventListener("click", () => props.onToggleCollapse?.());
    compact.appendChild(expandTrigger);

    const compactActions = document.createElement("div");
    compactActions.className = "ld-scene-panel__compact-actions";
    compactActions.appendChild(
      createButton({
        label: props.backLabel,
        icon: "layers",
        size: "sm",
        variant: "subtle",
        onClick: props.onBack,
      })
    );
    compactActions.appendChild(
      createIconButton({
        icon: "chevron-down",
        ariaLabel: props.expandAriaLabel ?? "Expand panel",
        variant: "ghost",
        onClick: props.onToggleCollapse,
      })
    );
    compact.appendChild(compactActions);
    panel.appendChild(compact);
    return panel;
  }

  const brandRow = document.createElement("div");
  brandRow.className = "ld-scene-panel__brand-row";
  const brand = document.createElement("div");
  brand.className = "ld-brand";
  brand.appendChild(createIconElement("ld-mark", { size: "sm", className: "ld-brand__mark" }));
  const brandText = document.createElement("span");
  brandText.textContent = props.brand;
  brand.appendChild(brandText);
  brandRow.appendChild(brand);

  const rightGroup = document.createElement("div");
  rightGroup.className = "ld-scene-panel__brand-actions";
  rightGroup.appendChild(
    createButton({
      label: props.backLabel,
      icon: "layers",
      size: "sm",
      variant: "subtle",
      onClick: props.onBack,
    })
  );
  if (props.onToggleCollapse) {
    const collapseBtn = createIconButton({
      icon: "chevron-up",
      ariaLabel: props.collapseAriaLabel ?? "Collapse panel",
      variant: "ghost",
      onClick: props.onToggleCollapse,
    });
    collapseBtn.classList.add("ld-scene-panel__collapse-btn");
    collapseBtn.setAttribute("aria-expanded", "true");
    rightGroup.appendChild(collapseBtn);
  }
  brandRow.appendChild(rightGroup);
  panel.appendChild(brandRow);

  const body = document.createElement("div");
  body.className = "ld-scene-panel__body";

  const h1 = document.createElement("h1");
  h1.className = "ld-headline";
  h1.textContent = props.title;
  body.appendChild(h1);

  const sub = document.createElement("div");
  sub.className = "ld-body-sm";
  sub.textContent = props.subtitle;
  body.appendChild(sub);

  const domainItems: Array<{
    value: DioramaDomain | "all";
    label?: string;
    icon?: IconName;
    ariaLabel?: string;
    title?: string;
  }> = [
    { value: "all", label: props.domainLabels.all },
    { value: "maritime", icon: "harbor", ariaLabel: props.domainLabels.maritime, title: props.domainLabels.maritime },
    { value: "rail", icon: "rail", ariaLabel: props.domainLabels.rail, title: props.domainLabels.rail },
  ];
  if (props.domainLabels.transit) {
    domainItems.push({
      value: "transit",
      icon: "bus",
      ariaLabel: props.domainLabels.transit,
      title: props.domainLabels.transit,
    });
  }
  domainItems.push({
    value: "aviation",
    icon: "aviation",
    ariaLabel: props.domainLabels.aviation,
    title: props.domainLabels.aviation,
  });

  body.appendChild(
    createSegmentedControl<DioramaDomain | "all">({
      ariaLabel: props.domainLabels.aria,
      value: props.domainFilter,
      fullWidth: true,
      items: domainItems,
      onChange: props.onDomainFilterChange,
    })
  );

  if (props.regions && props.regions.length > 0 && props.onSelectRegion) {
    const regionRow = document.createElement("div");
    regionRow.className = "ld-atlas-regions";
    if (props.regionAriaLabel) {
      regionRow.setAttribute("role", "group");
      regionRow.setAttribute("aria-label", props.regionAriaLabel);
    }
    for (const r of props.regions) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "ld-region-chip";
      chip.textContent = r.label;
      chip.addEventListener("click", () => props.onSelectRegion?.(r.id));
      regionRow.appendChild(chip);
    }
    body.appendChild(regionRow);
  }

  const list = document.createElement("div");
  list.className = "ld-atlas-list";
  for (const sc of props.scenes) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = sc.id === props.selectedSceneId ? "ld-atlas-item is-active" : "ld-atlas-item";

    const top = document.createElement("div");
    top.className = "ld-atlas-item__top";
    const nameWrap = document.createElement("span");
    nameWrap.className = "ld-atlas-item__name";
    nameWrap.appendChild(createIconElement(domainIcon(sc.domain), { size: "sm" }));
    const nameSpan = document.createElement("span");
    nameSpan.textContent = sc.name;
    nameWrap.appendChild(nameSpan);
    top.appendChild(nameWrap);

    top.appendChild(
      createStatusBadge({
        variant: sc.status === "live" ? "live" : "replay",
        label: sc.status === "live" ? props.statusLabels.live : props.statusLabels.blueprint,
      })
    );
    btn.appendChild(top);

    const meta = document.createElement("div");
    meta.className = "ld-atlas-item__meta ld-mono";
    meta.textContent = `${sc.countryCode} · ${sc.code}`;
    btn.appendChild(meta);

    btn.addEventListener("click", () => props.onSelectScene?.(sc.id));
    list.appendChild(btn);
  }
  body.appendChild(list);
  panel.appendChild(body);

  return panel;
}

export interface CatalogSceneCardProps {
  id: CatalogSceneId;
  domain: DioramaDomain;
  status: SceneStatus;
  name: string;
  code: string;
  countryCode: string;
  summary: string;
  feeds: readonly string[];
  verticalLayers: readonly string[];
  labels: {
    statusLive: string;
    statusBlueprint: string;
    feedsTitle: string;
    layersTitle: string;
    enterDiorama: string;
    proposeScene: string;
    close: string;
  };
  contributeUrl: string;
  onEnter?: () => void;
  onClose?: () => void;
}

export function createCatalogSceneCard(props: CatalogSceneCardProps): HTMLDivElement {
  const card = createPanel(true, "ld-vessel-card");

  const header = document.createElement("div");
  header.className = "ld-vessel-card__header";

  const ident = document.createElement("div");
  ident.className = "ld-vessel-card__ident";
  const iconBox = document.createElement("div");
  iconBox.className = "ld-vessel-card__icon-box";
  iconBox.appendChild(createIconElement(domainIcon(props.domain), { size: "md" }));
  ident.appendChild(iconBox);

  const textCol = document.createElement("div");
  textCol.style.minWidth = "0";
  const h2 = document.createElement("h2");
  h2.className = "ld-vessel-card__name";
  h2.textContent = props.name;
  const sub = document.createElement("div");
  sub.className = "ld-vessel-card__sub";
  sub.textContent = `${props.countryCode} · ${props.code}`;
  textCol.appendChild(h2);
  textCol.appendChild(sub);
  ident.appendChild(textCol);

  header.appendChild(ident);
  header.appendChild(
    createIconButton({
      icon: "close",
      ariaLabel: props.labels.close,
      variant: "ghost",
      onClick: props.onClose,
    })
  );
  card.appendChild(header);

  const badgeRow = document.createElement("div");
  badgeRow.appendChild(
    createStatusBadge({
      variant: props.status === "live" ? "live" : "replay",
      label: props.status === "live" ? props.labels.statusLive : props.labels.statusBlueprint,
    })
  );
  card.appendChild(badgeRow);

  const summary = document.createElement("div");
  summary.className = "ld-body-sm";
  summary.textContent = props.summary;
  card.appendChild(summary);

  const feedsLabel = document.createElement("div");
  feedsLabel.className = "ld-label-sm";
  feedsLabel.textContent = props.labels.feedsTitle;
  card.appendChild(feedsLabel);

  const feedsRow = document.createElement("div");
  feedsRow.className = "ld-chip-row";
  for (const f of props.feeds) {
    const chip = document.createElement("span");
    chip.className = "ld-tag-chip";
    chip.textContent = f;
    feedsRow.appendChild(chip);
  }
  card.appendChild(feedsRow);

  const layersLabel = document.createElement("div");
  layersLabel.className = "ld-label-sm";
  layersLabel.textContent = props.labels.layersTitle;
  card.appendChild(layersLabel);

  const layersRow = document.createElement("div");
  layersRow.className = "ld-chip-row";
  for (const l of props.verticalLayers) {
    const chip = document.createElement("span");
    chip.className = "ld-tag-chip";
    chip.appendChild(createIconElement("layers", { size: 12 }));
    const sp = document.createElement("span");
    sp.textContent = l;
    chip.appendChild(sp);
    layersRow.appendChild(chip);
  }
  card.appendChild(layersRow);

  const footer = document.createElement("div");
  footer.className = "ld-vessel-card__footer";
  if (props.status === "live") {
    footer.appendChild(
      createButton({
        label: props.labels.enterDiorama,
        icon: domainIcon(props.domain),
        variant: "solid",
        onClick: props.onEnter,
      })
    );
  } else {
    const a = document.createElement("a");
    a.className = "ld-btn ld-btn--solid ld-link-btn";
    a.href = props.contributeUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    const sp = document.createElement("span");
    sp.textContent = props.labels.proposeScene;
    a.appendChild(sp);
    a.appendChild(createIconElement("external-link", { size: "sm" }));
    footer.appendChild(a);
  }
  card.appendChild(footer);

  return card;
}
