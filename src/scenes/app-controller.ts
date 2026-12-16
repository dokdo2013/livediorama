import { LocalProjection } from "../core/projection";
import { DioramaCamera, HOUSE_VIEW } from "../core/camera";
import {
  DoubleTapDetector,
  interpretOrbitDrag,
  interpretWheelGesture,
  PanVelocityTracker,
  tapTolerancePx,
  TwoFingerGestureTracker,
} from "../core/gestures";
import {
  applyCustomOption,
  createSettingsForPreset,
  detectDeviceCapabilities,
  loadInitialRenderSettings,
  resolveRenderConfig,
  saveRenderSettings,
  type RenderPresetId,
  type RenderSettings,
  type ResolvedRenderConfig,
} from "../core/render-settings";
import { TimeEngine, resolveHudTheme } from "../core/time-engine";
import { VesselStore } from "../core/entities";
import {
  CorridorEntityStore,
  type CorridorSamplePayload,
  type CorridorVehicleSeed,
  type RenderedCorridorVehicle,
} from "../core/corridor-entities";
import { busStatusKey, formatUtc9Clock } from "../core/bus-seeds";
import { AviationEntityStore, type RenderedAircraft } from "../core/aviation-entities";
import { describeFlightRoute, type FlightRouteRowId } from "../core/flight-route";
import { NO_PUBLIC_AIS_COVERAGE, OpenWatersAisAdapter, SPARSE_PUBLIC_AIS_COVERAGE } from "../adapters/openwaters-ais";
import { loadSampleReplay } from "../adapters/replay-adapter";
import { fetchHarborWeather } from "../adapters/weather-metar";
import { fetchBerthSchedule } from "../adapters/berth-schedule";
import { fetchLiveFlights, type SampleFlightsPayload } from "../adapters/adsb-flights";
import { fetchLiveRail, LIVE_RAIL_COVERAGE, LIVE_RAIL_SCENES } from "../adapters/live-rail";
import { fetchLiveBuses, LIVE_BUS_SCENES } from "../adapters/live-buses";
import {
  fetchLiveTraffic,
  isVolumeOnlyTraffic,
  trafficObservedAgoMin,
  type LiveTrafficFlow,
} from "../adapters/live-traffic";
import { resolvePalette } from "../renderer/palette";
import type { HarborMapLayer } from "../renderer/map-layer";
import type { UrbanMapLayer, UrbanMapData } from "../renderer/urban-map-layer";
import type { AirportMapLayer, AirportMapData } from "../renderer/airport-map-layer";
import { StaticLayerCache } from "../renderer/diorama/static-cache";
import { heightScale as heightScaleFor } from "../renderer/diorama/geometry";
import { AmbientTraffic } from "../renderer/diorama/traffic";
import { StationLevels, levelsOnLoad } from "../renderer/diorama/levels";
import { getRegionStyle } from "../regions";
import { trafficDemand } from "../core/traffic-demand";
import { sceneOverlay, SCENE_TYPE } from "../design-system/scene-tokens";
import { Achievements } from "../core/achievements";
import { AmbientLife } from "../renderer/diorama/ambient";
import { drawCallout, type CalloutTarget } from "../renderer/diorama/callout";
import { maritimeSolarCast, shadowCast, sunPosition } from "../renderer/diorama/sun";
import { VesselRenderer, getEffectiveDimensions } from "../renderer/vessel-sprites";
import {
  MIN_SHIP_PX,
  drawScaleLimits,
  hullObb,
  isStopped,
  separateMoving,
  solveMoving,
  type ShipInput,
  type ShipPose,
} from "../renderer/berth-solver";
import { setSpriteDeviceScale, sharedModelSprites } from "../renderer/models/sprites";
import { setFullQuality } from "../renderer/render-quality";
import { CorridorSpriteRenderer, hudObstacleRects } from "../renderer/corridor-sprites";
import { AircraftSpriteRenderer } from "../renderer/aircraft-sprites";
import { AtmosphereLayer, parseWeatherPhenomena } from "../renderer/atmosphere";
import {
  ATLAS_REGION_PRESETS,
  WorldAtlasRenderer,
  type AtlasRegionId,
  type WorldAtlasPickResult,
} from "../renderer/world-atlas";
import {
  getLang,
  navStatusLabel,
  onLangChange,
  pickLocale,
  setLang,
  shipCategoryKey,
  shipCategoryLabel,
  t,
} from "../i18n";
import {
  getSceneManifest,
  getSceneTimezone,
  GLOBAL_SCENE_CATALOG,
  isSceneId,
  SCENE_LIST,
} from "./registry";
import { HarborEventFeed, TvDirector } from "./harbor-feed";
import {
  createCatalogSceneCard,
  createControlDock,
  createEntityInspectorCard,
  createLoadingCover,
  createMonitorOverlay,
  createScenePanel,
  createTimeBar,
  createVesselCard,
  createWorldAtlasPanel,
  type TimeBarHandle,
} from "../design-system/patterns";
import type { EntityInspectorField } from "../design-system/patterns";
import {
  createAboutModal,
  createCollectionModal,
  createSettingsModal,
} from "../design-system/modals";
import type { IconName } from "../design-system/icons";
import type { StatusBadgeVariant } from "../design-system/primitives";
import type { ProvenanceRowView } from "../design-system/patterns";
import { provenanceOf, type DataSourceOrigin, type Provenance } from "../types/diorama";
import { computeAviationHudCounts } from "../renderer/diorama/gateboard";
import { TaxiwayNetwork } from "../core/taxiway-router";
import type {
  AppViewMode,
  CatalogSceneId,
  DioramaDomain,
  HarborWeather,
  Locale,
  OsmMapData,
  RenderedVessel,
  ReplaySpeed,
  SceneId,
  SceneManifest,
  SurfaceMode,
  ThemeMode,
  ThemeName,
  WorldAtlasData,
} from "../types/diorama";

const GITHUB_URL = "https://github.com/dokdo2013/livediorama";
const GITHUB_CONTRIBUTE_URL =
  "https://github.com/dokdo2013/livediorama/issues/new?template=new_scene_proposal.yml";
const STORYBOOK_URL = "/storybook/";

function detectInitialScene(): SceneId {
  if (typeof window !== "undefined") {
    const q = new URLSearchParams(window.location.search).get("scene");
    if (isSceneId(q)) return q;
  }
  return "busan-north-port";
}

function detectInitialView(): AppViewMode {
  if (typeof window !== "undefined") {
    const v = new URLSearchParams(window.location.search).get("view");
    if (v === "world") return "world";
  }
  return "scene";
}

function detectInitialAt(): { lon: number; lat: number; zoom: number | null } | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("at");
  if (!raw) return null;
  const [lon, lat, zoom] = raw.split(",").map((v) => Number(v));
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) return null;
  return { lon, lat, zoom: Number.isFinite(zoom) && zoom > 0 ? zoom : null };
}

function detectWxOverride(): string | null {
  if (typeof window !== "undefined") {
    const wx = new URLSearchParams(window.location.search).get("wx");
    if (wx) return wx.trim().toUpperCase().slice(0, 16);
  }
  return null;
}

function detectInitialThemeMode(): ThemeMode {
  if (typeof window !== "undefined") {
    const th = new URLSearchParams(window.location.search).get("theme");
    if (th === "day" || th === "dusk" || th === "night" || th === "auto") return th;
  }
  return "auto";
}


/**
 * The three map layers are the largest modules in the app (about 480 KB of source together) and a
 * page only ever needs one family of them. They are imported on demand so the World Atlas and each
 * domain download only their own renderer (performance audit 2026-12-12: one 801 KB bundle for
 * every page). Each import is memoised; the harbour layer is shared because the other two build on it.
 */
let harborLayerModule: Promise<typeof import("../renderer/map-layer")> | null = null;
let urbanLayerModule: Promise<typeof import("../renderer/urban-map-layer")> | null = null;
let airportLayerModule: Promise<typeof import("../renderer/airport-map-layer")> | null = null;
const loadHarborLayer = () => (harborLayerModule ??= import("../renderer/map-layer"));
const loadUrbanLayer = () => (urbanLayerModule ??= import("../renderer/urban-map-layer"));
const loadAirportLayer = () => (airportLayerModule ??= import("../renderer/airport-map-layer"));

export class LiveDioramaApp {
  private readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  private readonly hudEl: HTMLDivElement;
  private readonly hudTopLeft: HTMLDivElement;
  private readonly hudTopRight: HTMLDivElement;
  private readonly hudBottomCenter: HTMLDivElement;
  private readonly hudBottomRight: HTMLDivElement;
  private readonly monitorRoot: HTMLDivElement;
  private readonly modalRoot: HTMLDivElement;
  private loadingEl: HTMLDivElement;

  private renderSettings: RenderSettings;
  private renderConfig: ResolvedRenderConfig;
  private panelCollapsed = false;
  private panelUserToggled = false;
  private fpsPillEl: HTMLDivElement | null = null;
  private fpsFrames = 0;
  private fpsWindowStartMs = performance.now();
  private measuredFps = 60;
  private lastRenderDrawMs = 0;

  private appView: AppViewMode = detectInitialView();
  private worldAtlas = new WorldAtlasRenderer();
  private worldAtlasLoaded = false;
  private worldDomainFilter: DioramaDomain | "all" = "all";
  private sceneDomainFilter: DioramaDomain | "all" = "all";
  private worldSelectedId: CatalogSceneId | null = "busan-new-port";
  private worldHovered: WorldAtlasPickResult | null = null;
  private readonly wxOverride: string | null = detectWxOverride();

  private scene: SceneManifest;
  private projection: LocalProjection;
  private camera: DioramaCamera;
  private readonly timeEngine = new TimeEngine();
  private readonly vesselStore: VesselStore;
  private readonly vesselRenderer: VesselRenderer;
  private readonly corridorStore: CorridorEntityStore;
  private readonly corridorRenderer = new CorridorSpriteRenderer();
  private readonly aviationStore: AviationEntityStore;
  /** True once a /api/flights answer has been read for this scene (a missing board is then evidence). */
  private gateboardPolled = false;
  private readonly aircraftRenderer = new AircraftSpriteRenderer();
  private readonly atmosphere = new AtmosphereLayer();
  private readonly feed = new HarborEventFeed();
  private readonly tvDirector = new TvDirector();

  private aisAdapter: OpenWatersAisAdapter;
  private mapLayer: HarborMapLayer | null = null;
  private urbanMapLayer: UrbanMapLayer | null = null;
  private airportMapLayer: AirportMapLayer | null = null;
  private atApplied = false;
  private readonly staticLayer = new StaticLayerCache();
  /** Buildings on their own layer, drawn over ground vehicles and their light beams. */
  private readonly blockLayer = new StaticLayerCache();
  /** Over-track station roofs, painted after surface trains and platform canopies. */
  private readonly roofLayer = new StaticLayerCache();
  /** Harbor scenes: baked stayed-bridge pylons and cables, painted over deck traffic. */
  private readonly overheadLayer = new StaticLayerCache();
  private dpr = 1;
  private traffic: AmbientTraffic | null = null;
  private ambient: AmbientLife | null = null;
  /** Map feature or vehicle the user pointed at (info callout). */
  private inspect: CalloutTarget | null = null;
  private inspectUntilMs = Infinity;
  /** True while a right-button or shift drag is turning/tilting the model. */
  private rotating = false;
  /** Pulled-out view of a multi-level station (null for scenes without one). */
  private levels: StationLevels | null = null;
  /** Active touch points, for two-finger pinch / twist / tilt. */
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private twoFingerGesture: TwoFingerGestureTracker | null = null;
  private readonly panVelocity = new PanVelocityTracker();
  private readonly doubleTap = new DoubleTapDetector();
  private activePointerType = "mouse";
  private compassNeedle: SVGElement | null = null;
  private compassHeading = NaN;
  private readonly achievements = new Achievements();
  /** Stopped ships snapped parallel to their quay, keyed by vessel and rough position. */
  /** Stopped ships solved together; reused until any of them gets a new AIS position. */
  private berthGroup: { key: string; poses: Map<string, ShipPose> } | null = null;
  /** Moving ships: land fix per position cell and heading bucket (shared, bounded). */
  private readonly movingFix = new Map<string, { key: string; dx: number; dy: number; heading: number | null; beam?: number }>();
  /** Moving hulls pushed apart from each other and from berthed ships. */
  private movingGroup: { key: string; extra: Map<string, { dx: number; dy: number }> } | null = null;
  /** Small-craft enlargement limits for the current poses and zoom step (drawScaleLimits). */
  private drawScaleGroup: { key: string; scales: Map<string, number> } | null = null;
  private weather: HarborWeather | null = null;
  private liveTraffic: LiveTrafficFlow | null = null;
  /** OSM bus corridors from the scene sample, reused as paths for official bus records */
  private busTemplates: CorridorVehicleSeed[] = [];
  private busFeedAnnounced = "";
  /** The "simulated buses" log line was shown for the current fallback period. */
  private busSimLogged = false;
  private busRetryTimer: number | null = null;
  private busRetryCount = 0;
  private trafficClockSec = performance.now() / 1000;

  private selectedId: string | null = null;
  private hoveredId: string | null = null;
  private followingId: string | null = null;
  private liveAvailable = false;
  /** Recorded AIS snapshot time of the current scene (for the "recorded" provenance label). */
  private recordedAtIso = "";
  /** One fallback notice per scene load, not one per poll. */
  private fallbackLogged = false;
  private surfaceMode: SurfaceMode = "explore";
  private activeModal: "collection" | "about" | "settings" | null = null;
  private collectionFilter = "all";
  private logOpen = true;
  private monitorChromeIdle = false;
  private monitorIdleTimer: number | null = null;
  private timeBarHandle: TimeBarHandle | null = null;
  private livePollTimer: number | null = null;
  private weatherPollTimer: number | null = null;
  private berthPollTimer: number | null = null;
  private sceneLoadToken = 0;

  private activePointerId: number | null = null;
  private dragging = false;
  private dragStart = { x: 0, y: 0 };
  private dragLast = { x: 0, y: 0 };
  private draggedDist = 0;

  private lastFrameMs = performance.now();
  private lastHudSyncMs = 0;
  private lastEventObserveMs = 0;
  private lastTimeBarRenderKey = "";
  private lastScenePanelRenderKey = "";
  private lastVesselCardRenderKey = "";

  constructor(root: HTMLElement) {
    this.root = root;
    const initCaps = detectDeviceCapabilities();
    this.renderSettings = loadInitialRenderSettings(initCaps);
    this.renderConfig = resolveRenderConfig(this.renderSettings, initCaps);
    this.panelCollapsed = this.shouldCollapsePanelByDefault();
    this.logOpen = this.getViewportTier() === "desktop";

    this.scene = getSceneManifest(detectInitialScene());
    const initTz = getSceneTimezone(this.scene);
    this.timeEngine.setTimezone(initTz.offsetMin, initTz.label);
    // Every log line is stamped with the scene clock the panel shows, never the host wall clock.
    this.feed.setClockSource(() => ({
      text: this.timeEngine.getLocalTimeString(false),
      epochMs: this.timeEngine.getDisplayEpochMs(),
    }));
    this.feed.setClock(this.timeEngine.getLocalTimeString(false));
    this.timeEngine.themeMode = detectInitialThemeMode();
    this.projection = new LocalProjection(this.scene.bbox);
    this.camera = new DioramaCamera(this.projection.worldBounds);
    this.camera.setView(this.scene.view ?? HOUSE_VIEW);
    this.vesselStore = new VesselStore(this.projection);
    this.vesselRenderer = new VesselRenderer(this.projection);
    this.corridorStore = new CorridorEntityStore(this.projection);
    this.aviationStore = new AviationEntityStore(this.projection);
    this.aisAdapter = new OpenWatersAisAdapter({ bbox: this.scene.aisBbox, sceneId: this.scene.id });

    this.root.innerHTML = "";
    const stage = document.createElement("div");
    stage.className = "ld-stage";

    this.canvas = document.createElement("canvas");
    this.canvas.id = "diorama-canvas";
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    this.ctx = ctx;
    stage.appendChild(this.canvas);

    const hud = document.createElement("div");
    hud.className = "ld-hud";
    this.hudEl = hud;

    this.hudTopLeft = document.createElement("div");
    this.hudTopLeft.className = "ld-hud__top-left";
    this.hudTopRight = document.createElement("div");
    this.hudTopRight.className = "ld-hud__top-right";
    this.hudBottomCenter = document.createElement("div");
    this.hudBottomCenter.className = "ld-hud__bottom-center";
    this.hudBottomRight = document.createElement("div");
    this.hudBottomRight.className = "ld-hud__bottom-right";

    hud.appendChild(this.hudTopLeft);
    hud.appendChild(this.hudTopRight);
    hud.appendChild(this.hudBottomCenter);
    hud.appendChild(this.hudBottomRight);

    this.monitorRoot = document.createElement("div");
    this.modalRoot = document.createElement("div");
    this.loadingEl = createLoadingCover({
      title: t("loadingTitle", { scene: this.getSceneName() }),
      subtitle: t("loadingSubtitle"),
    });

    stage.appendChild(hud);
    stage.appendChild(this.monitorRoot);
    stage.appendChild(this.modalRoot);
    stage.appendChild(this.loadingEl);
    this.root.appendChild(stage);

    document.documentElement.lang = getLang();
    document.documentElement.dataset.surface = this.surfaceMode;
    this.applyThemeAttribute("day");

    this.bindCanvasEvents();
    this.bindGlobalEvents();
    onLangChange(() => {
      this.updateDocumentTitle();
      this.renderStaticHud();
      this.renderDynamicHud(true);
      this.renderModal();
    });
  }

  private getSceneName(scene: SceneManifest = this.scene): string {
    return pickLocale(scene.nameEn, scene.nameKo);
  }

  private getSceneShort(scene: SceneManifest = this.scene): string {
    return pickLocale(scene.shortEn, scene.shortKo);
  }

  private updateDocumentTitle(): void {
    document.title =
      this.appView === "world"
        ? `${t("brand")} · ${t("worldAtlasTitle")}`
        : `${t("brand")} · ${this.getSceneName()}`;
  }

  private applyThemeAttribute(theme: ThemeName): void {
    if (document.documentElement.dataset.theme !== theme) {
      document.documentElement.dataset.theme = theme;
    }
  }

  private getViewportTier(): "mobile" | "tablet" | "desktop" {
    if (typeof window === "undefined") return "desktop";
    const w = window.innerWidth;
    const h = window.innerHeight;
    const coarse =
      typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
    if (w <= 640 || (h <= 520 && coarse)) return "mobile";
    if (w <= 1024) return "tablet";
    return "desktop";
  }

  private shouldCollapsePanelByDefault(): boolean {
    if (typeof window === "undefined") return false;
    const tier = this.getViewportTier();
    if (tier === "mobile") return true;
    return window.innerWidth <= 860;
  }

  private syncHudLayoutClasses(): void {
    const hasCard = this.hudBottomRight.childElementCount > 0;
    this.hudEl.classList.toggle("has-entity-card", hasCard);
    this.hudEl.classList.toggle("has-panel-open", !this.panelCollapsed);
  }

  private togglePanelCollapsed(forceCollapsed?: boolean): void {
    this.panelUserToggled = true;
    this.panelCollapsed = forceCollapsed ?? !this.panelCollapsed;
    this.lastScenePanelRenderKey = "";
    this.renderDynamicHud(true);
    this.syncHudLayoutClasses();
  }

  private applyRenderSettings(next: RenderSettings): void {
    this.renderSettings = next;
    saveRenderSettings(next);
    this.renderConfig = resolveRenderConfig(next, detectDeviceCapabilities());
    this.resizeCanvas();
    this.renderStaticHud();
    if (this.activeModal === "settings") {
      this.renderModal();
    }
  }

  private formatLivePerfMeter(): string {
    return t("perfLiveMeter", {
      fps: Math.round(this.measuredFps),
      dpr: this.dpr.toFixed(1),
      w: this.canvas.width,
      h: this.canvas.height,
    });
  }

  private resizeCanvas(): void {
    const caps = detectDeviceCapabilities();
    this.renderConfig = resolveRenderConfig(this.renderSettings, caps);
    const dpr = this.renderConfig.effectiveDpr;
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.dpr = dpr;
    setSpriteDeviceScale(dpr);
    this.staticLayer.invalidate();
    this.blockLayer.invalidate();
    this.roofLayer.invalidate();
    this.overheadLayer.invalidate();
    this.camera.setViewport(w, h);
    this.worldAtlas.setViewport(w, h);

    if (!this.panelUserToggled) {
      const autoCollapse = this.shouldCollapsePanelByDefault();
      if (autoCollapse !== this.panelCollapsed) {
        this.panelCollapsed = autoCollapse;
        this.lastScenePanelRenderKey = "";
        this.renderDynamicHud(true);
      }
    }
    this.syncHudLayoutClasses();
  }

  private resetCameraToScene(): void {
    const center = this.projection.lonLatToWorld(
      this.scene.defaultCenter.lon,
      this.scene.defaultCenter.lat
    );
    this.camera.setView(this.scene.view ?? HOUSE_VIEW);
    this.staticLayer.invalidate();
    this.blockLayer.invalidate();
    this.roofLayer.invalidate();
    this.overheadLayer.invalidate();
    this.camera.fitDefault(center.x, center.y, 0.88, this.scene.defaultZoomScale ?? 1.12);
    // Deep link to an exact view: ?at=lon,lat,zoom (zoom in pixels per meter, optional).
    const at = detectInitialAt();
    // The deep link is re-applied for the first 20 s: the scene load resets the camera more than once
    // (map, then live feeds), and the second reset used to drop the requested zoom.
    if (at && (!this.atApplied || performance.now() < 20_000)) {
      this.atApplied = true;
      const p = this.projection.lonLatToWorld(at.lon, at.lat);
      this.camera.fitDefault(p.x, p.y, 0.88, this.scene.defaultZoomScale ?? 1.12);
      if (at.zoom !== null) {
        this.camera.focusOn(p.x, p.y, at.zoom);
        this.camera.zoom = this.camera.targetZoom;
      }
    }
  }

  async start(): Promise<void> {
    this.resizeCanvas();
    this.worldAtlas.resetView();
    this.renderStaticHud();
    if (this.appView === "world") {
      await this.ensureWorldAtlasLoaded();
      this.showLoading(false);
      this.renderDynamicHud(true);
      // No scene is built behind the atlas. It used to load the default scene here, which downloaded
      // its relief, map and models and started its live polling while only the atlas was on screen
      // (Busan North Port: 290 KB + 4 API calls, measured 2026-12-12). Entering a hub or "back to
      // scene" goes through enterLiveScene, which builds the scene when no layer exists yet.
    } else {
      await this.loadScene(this.scene.id, false, true);
    }
    this.startPolling();
    this.lastFrameMs = performance.now();
    requestAnimationFrame(this.frameLoop);
  }

  private async ensureWorldAtlasLoaded(): Promise<void> {
    if (this.worldAtlasLoaded) return;
    try {
      const res = await fetch("/data/world-atlas.json");
      if (res.ok) {
        const data = (await res.json()) as WorldAtlasData;
        this.worldAtlas.setData(data);
        this.worldAtlasLoaded = true;
      }
    } catch (err) {
      console.error("[LiveDiorama] World Atlas load error:", err);
    }
  }

  async openWorldAtlas(): Promise<void> {
    this.appView = "world";
    this.surfaceMode = "explore";
    document.documentElement.dataset.surface = "explore";
    this.tvDirector.stop();
    this.worldSelectedId = this.scene.id;
    this.syncUrlParams();
    this.updateDocumentTitle();
    await this.ensureWorldAtlasLoaded();
    this.worldAtlas.resetView();
    this.lastScenePanelRenderKey = "";
    this.lastVesselCardRenderKey = "";
    this.renderStaticHud();
    this.renderDynamicHud(true);
  }

  /** True once a scene's map layer is built (false behind a cold-started World Atlas). */
  private hasSceneLayer(): boolean {
    return Boolean(this.mapLayer || this.urbanMapLayer || this.airportMapLayer);
  }

  async enterLiveScene(sceneId: SceneId): Promise<void> {
    const switching = sceneId !== this.scene.id || !this.hasSceneLayer();
    this.appView = "scene";
    this.syncUrlParams();
    this.updateDocumentTitle();
    this.lastScenePanelRenderKey = "";
    this.lastVesselCardRenderKey = "";
    if (switching) {
      await this.loadScene(sceneId, true, true);
    } else {
      this.renderStaticHud();
      this.renderDynamicHud(true);
    }
  }

  async switchScene(nextId: SceneId): Promise<void> {
    if (nextId === this.scene.id && this.appView === "scene") return;
    this.appView = "scene";
    await this.loadScene(nextId, true, true);
  }

  private isMaritimeScene(): boolean {
    return this.scene.domain === "maritime";
  }

  private isAviationScene(): boolean {
    return this.scene.domain === "aviation";
  }

  private async loadScene(sceneId: SceneId, announce: boolean, showCover: boolean): Promise<void> {
    const token = ++this.sceneLoadToken;
    this.scene = getSceneManifest(sceneId);
    const tz = getSceneTimezone(this.scene);
    this.timeEngine.setTimezone(tz.offsetMin, tz.label);
    this.feed.setClock(this.timeEngine.getLocalTimeString(false));
    this.selectedId = null;
    this.hoveredId = null;
    this.followingId = null;
    this.collectionFilter = "all";
    this.liveAvailable = false;
    this.fallbackLogged = false;
    this.recordedAtIso = "";
    this.liveTraffic = null;

    this.updateDocumentTitle();
    this.syncUrlParams();
    if (showCover) this.showLoading(true);

    // Start fetching this domain's map layer code alongside the scene data (split chunks, see below).
    if (this.scene.domain === "maritime") void loadHarborLayer();
    else if (this.scene.domain === "aviation") void loadAirportLayer();
    else void loadUrbanLayer();

    this.projection = new LocalProjection(this.scene.bbox);
    this.camera.setWorldBounds(this.projection.worldBounds);
    // Airfields have the finest ground detail (stand paint, bridges), so they zoom closer.
    this.camera.maxZoom =
      this.scene.domain === "aviation" ? 4.4 : this.scene.domain === "rail" || this.scene.domain === "transit" ? 6 : 2.6;
    this.camera.setView(this.scene.view ?? HOUSE_VIEW);
    this.staticLayer.invalidate();
    this.blockLayer.invalidate();
    this.roofLayer.invalidate();
    this.overheadLayer.invalidate();
    this.vesselStore.resetForScene(this.projection);
    this.vesselRenderer.setProjection(this.projection);
    this.corridorStore.resetForScene(this.projection);
    this.aviationStore.resetForScene(this.projection);
    this.aisAdapter = new OpenWatersAisAdapter({ bbox: this.scene.aisBbox, sceneId: this.scene.id });
    this.feed.clear();

    try {
      if (this.isMaritimeScene()) {
        this.urbanMapLayer = null;
        this.airportMapLayer = null;
        const [mapRes, replay, berthData] = await Promise.all([
          fetch(this.scene.mapUrl),
          loadSampleReplay(this.scene.sampleReplayUrl),
          this.scene.sampleBerthsUrl || this.scene.liveBerthsApiUrl
            ? fetchBerthSchedule(this.scene.liveBerthsApiUrl, this.scene.sampleBerthsUrl)
            : Promise.resolve(null),
        ]);
        if (token !== this.sceneLoadToken) return;
        if (!mapRes.ok) throw new Error(`Map HTTP ${mapRes.status}`);
        const mapData = (await mapRes.json()) as OsmMapData;

      const { HarborMapLayer } = await loadHarborLayer();
      if (token !== this.sceneLoadToken) return;
      this.mapLayer = new HarborMapLayer(mapData, this.projection, this.scene);
      this.staticLayer.invalidate();
    this.blockLayer.invalidate();
    this.roofLayer.invalidate();
    this.overheadLayer.invalidate();
      this.traffic = new AmbientTraffic(
        [...this.mapLayer.roadChains, ...this.mapLayer.minorRoadChains],
        this.mapLayer.railChains,
        getRegionStyle(this.scene.region)
      );
      this.levels = null;
      this.berthGroup = null;
      this.movingGroup = null;
      this.drawScaleGroup = null;
      this.movingFix.clear();
      const sceneCenter = this.projection.lonLatToWorld(
        this.scene.defaultCenter.lon,
        this.scene.defaultCenter.lat
      );
      this.ambient = new AmbientLife(
        this.mapLayer.cranes.map((c): [number, number] => [c.x, c.y]),
        [sceneCenter.x, sceneCenter.y],
        Math.max(this.projection.worldBounds.width, this.projection.worldBounds.height)
      );
      this.inspect = null;
      this.vesselStore.setReplayDataset(replay.vessels);
      if (berthData && berthData.berths.length > 0) {
        this.vesselStore.setBerthSchedule(berthData.berths);
      }
      this.timeEngine.setRecordedAt(replay.recordedAt);
      this.recordedAtIso = replay.recordedAt;
      // Live is the default everywhere; the recorded 6h Timelapse plays only when chosen.
      this.timeEngine.setMode("live");
      this.weather = replay.weather;
      this.resetCameraToScene();

        if (announce) {
          this.feed.pushSystem("logSceneSwitched", { scene: this.getSceneName() });
        }
        if (berthData && berthData.berths.length > 0) {
          this.feed.pushSystem("logBerthSynced", { n: berthData.berths.length });
        }
      } else if (this.isAviationScene()) {
        this.mapLayer = null;
        this.urbanMapLayer = null;
        const [mapRes, flightsRes] = await Promise.all([
          fetch(this.scene.mapUrl),
          fetch(this.scene.sampleFlightsUrl ?? this.scene.sampleReplayUrl),
        ]);
        if (token !== this.sceneLoadToken) return;
        if (!mapRes.ok) throw new Error(`Map HTTP ${mapRes.status}`);
        const airportData = (await mapRes.json()) as AirportMapData;
        const flightsPayload = flightsRes.ok
          ? ((await flightsRes.json()) as SampleFlightsPayload)
          : null;

        const { AirportMapLayer } = await loadAirportLayer();
        if (token !== this.sceneLoadToken) return;
        this.airportMapLayer = new AirportMapLayer(airportData, this.projection, this.scene.terrainUrl, this.scene.terrainMarginM);
        this.aviationStore.setTaxiwayNetwork(
          new TaxiwayNetwork(airportData.layers.taxiways ?? [], airportData.layers.runways ?? [], this.projection)
        );
        this.gateboardPolled = false;
        this.levels = null;
        this.traffic = null;
        this.ambient = null;
        this.inspect = null;
        this.staticLayer.invalidate();
    this.blockLayer.invalidate();
    this.roofLayer.invalidate();
    this.overheadLayer.invalidate();
        this.aviationStore.setSampleFlights(flightsPayload?.flights ?? []);
        if (flightsPayload?.recordedAt) {
          this.timeEngine.setRecordedAt(flightsPayload.recordedAt);
        }
        this.timeEngine.setMode("live");
        this.weather = null;
        this.resetCameraToScene();

        if (announce) {
          this.feed.pushSystem("logSceneSwitched", { scene: this.getSceneName() });
        }
        // Live ADS-B only; the simulated runway pattern appears only if the feed is empty or down.
        this.feed.pushSystem("logAdsbLiveOnly");
      } else {
        this.mapLayer = null;
        this.airportMapLayer = null;
        const [mapRes, corridorRes] = await Promise.all([
          fetch(this.scene.mapUrl),
          fetch(this.scene.sampleCorridorUrl ?? this.scene.sampleReplayUrl),
        ]);
        if (token !== this.sceneLoadToken) return;
        if (!mapRes.ok) throw new Error(`Map HTTP ${mapRes.status}`);
        const urbanData = (await mapRes.json()) as UrbanMapData;
        const corridorPayload = corridorRes.ok
          ? ((await corridorRes.json()) as CorridorSamplePayload)
          : null;

        const region = getRegionStyle(this.scene.region);
        const { UrbanMapLayer } = await loadUrbanLayer();
        if (token !== this.sceneLoadToken) return;
        const urban = new UrbanMapLayer(urbanData, this.projection, region, {
          url: this.scene.terrainUrl,
          marginM: this.scene.terrainMarginM,
        });
        // The relief arrives asynchronously after the first bake, so drop it once it lands.
        urban.onTerrainReady = () => {
          this.staticLayer.invalidate();
        };
        this.urbanMapLayer = urban;
        this.staticLayer.invalidate();
    this.blockLayer.invalidate();
    this.roofLayer.invalidate();
    this.overheadLayer.invalidate();
        const seeds = corridorPayload?.trains ?? corridorPayload?.buses ?? [];
        this.traffic = new AmbientTraffic(urban.roadChains, [], region);
        const urbanCenter = this.projection.lonLatToWorld(
          this.scene.defaultCenter.lon,
          this.scene.defaultCenter.lat
        );
        this.ambient = new AmbientLife(
          [],
          [urbanCenter.x, urbanCenter.y],
          Math.max(this.projection.worldBounds.width, this.projection.worldBounds.height)
        );
        this.inspect = null;
        this.levels = this.scene.stationLevels
          ? new StationLevels(
              this.scene.stationLevels,
              this.projection,
              urban.levelTracks,
              seeds
                .filter((sd) => sd.domain === "rail" && sd.lineCode)
                .map((sd) => ({
                  lineCode: sd.lineCode ?? "",
                  stopRatio: sd.stopRatio,
                  pts: sd.track.map(([lon, lat]): [number, number] => {
                    const w = this.projection.lonLatToWorld(lon, lat);
                    return [w.x, w.y];
                  }),
                }))
            )
          : null;
        if (this.levels && levelsOnLoad(this.scene.stationLevels?.openOnLoad)) {
          this.levels.openPreview();
          this.toggleLevelsButtonState();
        }
        this.corridorStore.setSeeds(seeds);
        this.corridorStore.setLiveCoverage(LIVE_RAIL_COVERAGE[this.scene.id] ?? []);
        this.busTemplates = this.scene.domain === "transit" ? seeds : [];
        this.busFeedAnnounced = "";
        this.busSimLogged = false;
        this.busRetryCount = 0;
        if (this.busRetryTimer != null) {
          window.clearTimeout(this.busRetryTimer);
          this.busRetryTimer = null;
        }
        if (corridorPayload?.recordedAt) {
          this.timeEngine.setRecordedAt(corridorPayload.recordedAt);
        }
        this.timeEngine.setMode("live");
        this.weather = null;
        this.resetCameraToScene();

        if (announce) {
          this.feed.pushSystem("logSceneSwitched", { scene: this.getSceneName() });
        }
        // Scenes with an official bus feed log the simulation only if that feed does not answer (pollLiveBuses).
        if (!LIVE_BUS_SCENES.has(this.scene.id)) {
          this.feed.pushSystem(this.scene.domain === "transit" ? "logCorridorReadyBus" : "logCorridorReady", { n: seeds.length });
        }
      }
    } catch (err) {
      console.error("[LiveDiorama] Scene load error:", err);
    }

    if (token !== this.sceneLoadToken) return;
    this.achievements.visit(
      this.scene.id,
      SCENE_LIST.map((sc) => sc.id)
    );
    if (showCover) this.showLoading(false);
    this.lastScenePanelRenderKey = "";
    this.renderStaticHud();
    this.renderDynamicHud(true);

    if (this.isMaritimeScene()) {
      void this.pollLiveAis(token);
      void this.pollLiveTraffic(token);
    } else if (this.isAviationScene()) {
      void this.pollLiveFlights(token);
    } else {
      if (LIVE_RAIL_SCENES.has(this.scene.id)) {
        void this.pollLiveRail(token);
      }
      if (LIVE_BUS_SCENES.has(this.scene.id)) {
        void this.pollLiveBuses(token);
      }
      void this.pollLiveTraffic(token);
    }
    void this.pollWeather(token);
  }

  private syncUrlParams(): void {
    try {
      const url = new URL(window.location.href);
      if (this.appView === "world") {
        url.searchParams.set("view", "world");
      } else {
        url.searchParams.delete("view");
      }
      if (this.scene.id === "busan-north-port") {
        url.searchParams.delete("scene");
      } else {
        url.searchParams.set("scene", this.scene.id);
      }
      window.history.replaceState({}, "", url.toString());
    } catch {
      // ignore
    }
  }

  private showLoading(visible: boolean): void {
    const next = createLoadingCover({
      title: t("loadingTitle", { scene: this.getSceneName() }),
      subtitle: t("loadingSubtitle"),
      hidden: !visible,
    });
    this.loadingEl.replaceWith(next);
    this.loadingEl = next;
  }

  private startPolling(): void {
    if (this.livePollTimer != null) window.clearInterval(this.livePollTimer);
    if (this.weatherPollTimer != null) window.clearInterval(this.weatherPollTimer);
    if (this.berthPollTimer != null) window.clearInterval(this.berthPollTimer);

    this.livePollTimer = window.setInterval(() => {
      // Nothing is drawn from live data while the atlas is open; the scene polls again on entry.
      if (this.appView === "world") return;
      if (this.isMaritimeScene()) void this.pollLiveAis(this.sceneLoadToken);
      else if (this.isAviationScene()) void this.pollLiveFlights(this.sceneLoadToken);
      else if (LIVE_RAIL_SCENES.has(this.scene.id)) void this.pollLiveRail(this.sceneLoadToken);
      else if (LIVE_BUS_SCENES.has(this.scene.id)) void this.pollLiveBuses(this.sceneLoadToken);
    }, 20_000);
    this.weatherPollTimer = window.setInterval(() => {
      if (this.appView === "world") return;
      void this.pollWeather(this.sceneLoadToken);
      if (!this.isAviationScene()) void this.pollLiveTraffic(this.sceneLoadToken);
    }, 300_000);
    this.berthPollTimer = window.setInterval(() => {
      if (this.appView === "world") return;
      void this.pollBerths(this.sceneLoadToken);
    }, 600_000);
  }

  private async pollLiveAis(token: number): Promise<void> {
    if (!this.isMaritimeScene()) return;
    let vesselsSeen = 0;
    try {
      const snap = await this.aisAdapter.fetchSnapshot();
      if (token !== this.sceneLoadToken) return;
      vesselsSeen = snap.vessels.length;
      if (snap.vessels.length > 0) {
        const wasAvailable = this.liveAvailable;
        this.liveAvailable = true;
        this.vesselStore.ingestLiveSnapshot(snap.vessels);
        if (!wasAvailable) {
          this.feed.pushSystem("logLiveConnected", { n: snap.vessels.length });
        }
      }
    } catch {
      if (token !== this.sceneLoadToken) return;
    }
    // Live AIS empty or unreachable: the recorded snapshot (real AIS, labelled "recorded")
    // stands in until a live vessel arrives. It is never drawn next to live vessels.
    // Where public reception is known to be sparse an old snapshot would stand in for most of the day, so
    // those scenes show the honest live count (0) instead of days-old recorded ships.
    const fallback =
      vesselsSeen === 0 && this.vesselStore.liveVessels.size === 0 && !SPARSE_PUBLIC_AIS_COVERAGE.has(this.scene.id);
    const changed = fallback !== this.vesselStore.recordedFallback;
    this.vesselStore.recordedFallback = fallback;
    if (fallback && !this.fallbackLogged) {
      this.fallbackLogged = true;
      if (this.vesselStore.replayVessels.length > 0) {
        this.feed.pushSystem("logAisRecordedFallback", { time: this.formatRecordedAt() });
      } else {
        this.feed.pushSystem(NO_PUBLIC_AIS_COVERAGE.has(this.scene.id) ? "logAisNoCoverage" : "logAisNoData");
      }
    }
    if (changed || vesselsSeen > 0) this.renderDynamicHud(true);
  }

  private formatRecordedAt(): string {
    const ms = Date.parse(this.recordedAtIso);
    if (!Number.isFinite(ms)) return "--";
    return `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;
  }

  private async pollLiveFlights(token: number): Promise<void> {
    if (!this.isAviationScene()) return;
    const data = await fetchLiveFlights(this.scene.id);
    if (token !== this.sceneLoadToken) return;
    // Live parks from the cached board only: no decorative airframe beside live data.
    this.airportMapLayer?.setGateboard(data?.gateboard, { live: this.timeEngine.mode !== "replay" });
    if (this.airportMapLayer && this.timeEngine.mode !== "replay") {
      this.aviationStore.setScheduleTaxiing(data?.gateboard?.taxiing, this.airportMapLayer.standAnchors());
    } else {
      this.aviationStore.setScheduleTaxiing([], new Map());
    }
    this.gateboardPolled = true;
    if (data && data.aircraft.length > 0) {
      const wasLive = this.liveAvailable;
      this.liveAvailable = true;
      this.aviationStore.ingestLiveAircraft(data.aircraft);
      if (!wasLive) {
        this.feed.pushSystem("logAdsbLive", { n: data.aircraft.length });
      }
    } else {
      // An empty or failed answer still ages out aircraft not seen for 90 s.
      this.aviationStore.ingestLiveAircraft([]);
    }
    // No live aircraft (feed empty or down): simulated runway pattern, labelled, never mixed in.
    const fallback = this.aviationStore.liveCount === 0;
    const changed = fallback !== this.aviationStore.simulatedFallback;
    this.aviationStore.simulatedFallback = fallback;
    if (fallback && !this.fallbackLogged && this.aviationStore.showsSimulated("live")) {
      this.fallbackLogged = true;
      this.feed.pushSystem("logAdsbFallback");
    }
    if (changed || (data?.aircraft.length ?? 0) > 0) this.renderDynamicHud(true);
  }

  private railNearbyLive: { scene: string; provider: string; observedAt: string; live: number; routes: string[]; stale?: boolean } | null = null;
  private railNearbyRail: { scene: string; provider: string; observedAt: string; live: number; routes: string[] } | null = null;

  private async pollLiveRail(token: number): Promise<void> {
    if (!LIVE_RAIL_SCENES.has(this.scene.id)) return;
    const data = await fetchLiveRail(this.scene.id);
    if (token !== this.sceneLoadToken) return;
    const wasActive = this.corridorStore.liveFeedActive;
    if (!data) {
      // Feed unreachable: every corridor falls back to its labelled simulated vehicle.
      this.corridorStore.markLiveFeedDown();
      if (wasActive) this.renderDynamicHud(true);
      return;
    }
    const prevNearby = this.railNearbyLive?.live ?? -1;
    this.railNearbyLive = data.nearbyLive ? { scene: this.scene.id, ...data.nearbyLive } : null;
    const prevNearbyRail = this.railNearbyRail?.live ?? -1;
    this.railNearbyRail = data.nearbyRail ? { scene: this.scene.id, ...data.nearbyRail } : null;
    const wasLive = this.corridorStore.liveCount > 0;
    // The station's own names, so a feed record whose destination is this station is tagged as
    // arriving rather than boarding.
    const stationNames = [
      this.getSceneName(),
      this.scene.nameEn,
      this.scene.nameKo,
      this.scene.shortEn,
      this.scene.shortKo,
    ].filter((v): v is string => Boolean(v));
    const matched = this.corridorStore.ingestLiveTrains(data.trains, data.provider, stationNames);
    if (matched > 0) {
      this.liveAvailable = true;
      if (!wasLive) {
        this.feed.pushSystem("logLiveRailConnected", {
          provider: data.provider,
          n: matched,
        });
      }
    }
    if (
      wasActive !== this.corridorStore.liveFeedActive ||
      matched > 0 ||
      prevNearby !== (this.railNearbyLive?.live ?? -1) ||
      prevNearbyRail !== (this.railNearbyRail?.live ?? -1)
    ) {
      this.renderDynamicHud(true);
    }
  }

  /**
   * Official bus data (TAGO / ODPT / GTFS-JP). On success the sample simulation is replaced, even when the
   * feed has no buses near the terminal right now; on failure the labelled sample simulation stays.
   */
  private async pollLiveBuses(token: number): Promise<void> {
    if (!LIVE_BUS_SCENES.has(this.scene.id)) return;
    const data = await fetchLiveBuses(this.scene.id);
    if (token !== this.sceneLoadToken) return;
    if (!data) {
      // Feed unreachable: back to the labelled sample simulation, never stale official buses.
      if (this.corridorStore.busFeedActive) {
        this.corridorStore.setSeeds(this.busTemplates);
        this.liveAvailable = false;
        this.busFeedAnnounced = "";
        this.renderDynamicHud(true);
      }
      if (!this.busSimLogged) {
        this.busSimLogged = true;
        this.feed.pushSystem("logBusFeedFallback", { n: this.busTemplates.length });
      }
      // Until the feed first answers, retry sooner than the 20 s poll (4 s, 8 s, 12 s).
      if (this.busRetryCount < 3 && this.busRetryTimer == null) {
        this.busRetryCount += 1;
        this.busRetryTimer = window.setTimeout(() => {
          this.busRetryTimer = null;
          if (token === this.sceneLoadToken && !this.corridorStore.busFeedActive) void this.pollLiveBuses(token);
        }, 4000 * this.busRetryCount);
      }
      return;
    }
    this.busSimLogged = false;
    const live = this.corridorStore.setLiveBuses(data.buses, this.busTemplates, data.provider);
    // `live` counts records the provider marked live; the rest are official timetable entries. The
    // log used to print these two straight through, and when the provider returned every record as
    // live it read "22 live, 10 timetable" for 22 vehicles in total (2026-07 Seoul Express Bus
    // review). The total is printed as well so the line cannot exceed the fleet.
    const timetable = Math.max(0, data.buses.length - live);
    this.liveAvailable = live > 0;
    const sig = data.buses.length > 0 ? "on" : "empty";
    if (sig !== this.busFeedAnnounced) {
      this.busFeedAnnounced = sig;
      this.feed.pushSystem(data.buses.length > 0 ? "logLiveBusConnected" : "logBusFeedEmpty", {
        provider: data.provider,
        live: Math.min(live, data.buses.length),
        timetable,
        total: data.buses.length,
      });
    }
    this.renderDynamicHud(true);
  }

  private async pollBerths(token: number): Promise<void> {
    if (!this.scene.liveBerthsApiUrl && !this.scene.sampleBerthsUrl) return;
    const data = await fetchBerthSchedule(
      this.scene.liveBerthsApiUrl,
      this.scene.sampleBerthsUrl
    );
    if (token !== this.sceneLoadToken) return;
    if (data && data.berths.length > 0) {
      this.vesselStore.setBerthSchedule(data.berths);
      this.renderDynamicHud(true);
    }
  }

  private async pollLiveTraffic(token: number): Promise<void> {
    if (this.isAviationScene()) return;
    const data = await fetchLiveTraffic(this.scene.id);
    if (token !== this.sceneLoadToken || !data) return;
    const wasLive = Boolean(this.liveTraffic?.live);
    this.liveTraffic = data;
    if (data.live && !wasLive && data.currentSpeedKmh != null) {
      this.feed.pushSystem("logLiveTrafficConnected", {
        provider: data.provider,
        spd: data.currentSpeedKmh,
      });
      this.renderDynamicHud(true);
    } else if (!wasLive && isVolumeOnlyTraffic(data) && typeof data.volumeRatio === "number") {
      this.feed.pushSystem("logLiveTrafficVolumeConnected", {
        provider: data.provider,
        pct: Math.round(data.volumeRatio * 100),
        ago: trafficObservedAgoMin(data, Date.now()) ?? "--",
      });
      this.renderDynamicHud(true);
    }
  }

  private async pollWeather(token: number): Promise<void> {
    const w = await fetchHarborWeather(this.scene.id, this.weather, true);
    if (token !== this.sceneLoadToken) return;
    if (w) {
      this.weather = w;
      this.renderDynamicHud(true);
    }
  }

  private getBadgeState(): { variant: StatusBadgeVariant; label: string } {
    if (this.timeEngine.mode === "replay") {
      return { variant: "replay", label: t("modeReplayBadge") };
    }
    if (this.isAviationScene()) {
      if (this.aviationStore.liveCount > 0) return { variant: "live", label: t("modeAdsbBadge") };
      return this.aviationStore.showsSimulated("live")
        ? { variant: "stale", label: t("modeSimulatedBadge") }
        : { variant: "stale", label: t("modeFallbackBadge") };
    }
    if (!this.isMaritimeScene()) {
      return this.corridorStore.liveCount > 0
        ? { variant: "live", label: t(this.scene.domain === "transit" ? "modeLiveBusBadge" : "modeLiveRailBadge") }
        : this.corridorStore.busFeedActive
          ? { variant: "replay", label: t("modeTimetableBadge") }
          : { variant: "stale", label: t("modeSimulatedBadge") };
    }
    if (this.vesselStore.liveVessels.size > 0) return { variant: "live", label: t("modeLiveBadge") };
    if (this.vesselStore.showsRecordedFallback()) return { variant: "replay", label: t("modeRecordedBadge") };
    if (this.vesselStore.berthVessels.length > 0) return { variant: "replay", label: t("modeTimetableBadge") };
    if (NO_PUBLIC_AIS_COVERAGE.has(this.scene.id)) return { variant: "offline", label: t("modeNoAisCoverageBadge") };
    return { variant: "stale", label: t("modeFallbackBadge") };
  }

  private provenanceBadge(p: Provenance): { variant: StatusBadgeVariant; label: string } {
    switch (p) {
      case "live":
        return { variant: "live", label: t("provLive") };
      case "timetable":
        return { variant: "replay", label: t("provTimetable") };
      case "recorded":
        return { variant: "replay", label: t("provRecorded") };
      default:
        return { variant: "stale", label: t("provSimulated") };
    }
  }

  private sourceBadge(source: DataSourceOrigin | undefined): { variant: StatusBadgeVariant; label: string } {
    return this.provenanceBadge(provenanceOf(source));
  }

  /** One row per drawn layer: what it is and where it comes from (docs/data-provenance.md). */
  private getProvenanceRows(): ProvenanceRowView[] {
    const rows: ProvenanceRowView[] = [];
    // `noneLabel` names the layer whose data is missing. Without it every empty layer took the
    // general fallback badge, so the ADS-B line sat under "NO LIVE GATE DATA" while the Gates line
    // below it showed a live board with 57 airframes (2026-07 Dubai review: "both can't be true").
    const row = (p: Provenance | "none" | "tuned", detail: string, noneLabel?: "modeFallbackBadge" | "modeNoAircraftBadge" | "modeNoLiveBadge"): void => {
      const b =
        p === "none"
          ? { variant: "offline" as const, label: t(noneLabel ?? "modeNoLiveBadge") }
          : p === "tuned"
            ? // simulated vehicles whose speed/density follow a live measurement: not "no live feed"
              { variant: "replay" as const, label: t("provSimTuned") }
            : this.provenanceBadge(p);
      rows.push({ variant: b.variant, label: b.label, detail });
    };
    const timelapse = this.timeEngine.mode === "replay";

    if (this.isMaritimeScene()) {
      if (timelapse) {
        if (this.vesselStore.replayVessels.length > 0) row("recorded", t("provTimelapseAisDetail"));
      } else if (this.vesselStore.liveVessels.size > 0) {
        let ferries = 0;
        for (const v of this.vesselStore.liveVessels.values()) if (v.source === "gtfs_rt") ferries++;
        const aisLive = this.vesselStore.liveVessels.size - ferries;
        if (aisLive > 0) {
          row(
            "live",
            SPARSE_PUBLIC_AIS_COVERAGE.has(this.scene.id)
              ? t("provLiveAisSparseDetail", { n: aisLive })
              : t("provLiveAisDetail")
          );
        }
        if (ferries > 0) row("live", t("provLiveFerryDetail"));
      } else if (this.vesselStore.showsRecordedFallback()) {
        row("recorded", t("provRecordedAisDetail", { time: this.formatRecordedAt() }));
      } else {
        row(
          "none",
          t(
            NO_PUBLIC_AIS_COVERAGE.has(this.scene.id)
              ? "provNoAisCoverageDetail"
              : SPARSE_PUBLIC_AIS_COVERAGE.has(this.scene.id)
                ? "provNoAisSparseDetail"
                : "provNoAisDetail"
          )
        );
      }
      if (this.vesselStore.berthVessels.length > 0) {
        const terminals = [...new Set(this.vesselStore.berthVessels.map((v) => v.terminal).filter(Boolean))];
        row("timetable", t("provBerthDetail", { src: terminals.join(", ") }));
      }
    } else if (this.isAviationScene()) {
      if (timelapse) row("simulated", t("provTimelapseAircraftDetail"));
      else if (this.aviationStore.liveCount > 0) row("live", t("provLiveAdsbDetail"));
      else if (this.aviationStore.showsSimulated("live")) row("simulated", t("provSimAircraftDetail"));
      else row("none", t("provNoAircraftDetail"), "modeNoAircraftBadge");
      // Parking provenance is separate from the airborne feed: the apron is
      // boarded from the cached FlightAware board, or deliberately left empty.
      const parking = this.airportMapLayer?.parkingSummary();
      // Only row this once the board has actually been read: before the first
      // answer there is nothing truthful to say about the apron.
      if (parking && parking.authority === "board" && this.gateboardPolled) {
        const board = this.airportMapLayer?.currentGateboard;
        if (parking.docked.length > 0) {
          const src = String(board?.source || "");
          const offKey = src.replace(/^flightaware\+/, "");
          const isMerged = src.startsWith("flightaware+");
          const OFFICIAL_NAMES: Record<string, { en: string; ko: string }> = {
            incheon: { en: "Incheon Airport (IIAC)", ko: "인천공항공사 공식 운항" },
            haneda: { en: "Tokyo Haneda Airport", ko: "도쿄 하네다 공항 공식 운항" },
            heathrow: { en: "London Heathrow Airport", ko: "런던 히드로 공항 공식 운항" },
            frankfurt: { en: "Frankfurt Airport (Fraport)", ko: "프랑크푸르트 공항 공식 운항" },
            dubai: { en: "Dubai Airports (DXB)", ko: "두바이 공항 공식 운항" },
          };
          const off = OFFICIAL_NAMES[offKey];
          if (off) {
            const provider = pickLocale(off.en, off.ko);
            row("live", t(isMerged ? "provGateboardOfficialMergedDetail" : "provGateboardOfficialDetail", { n: parking.docked.length, provider }));
          } else {
            row("live", t("provGateboardParkedDetail", { n: parking.docked.length }));
          }
        }
        else if (board && board.parked.length > 0) row("none", t("provGateboardUnmatchedDetail", { n: board.parked.length }), "modeFallbackBadge");
        else row("none", t("provGateboardNoneDetail"), "modeFallbackBadge");
      }
      if (!timelapse && this.aviationStore.scheduleTaxiCount > 0) {
        // The taxi row is estimated from schedule times, not a live position feed, so it must not
        // wear the green Live badge (2026-07 Heathrow review: "the Taxiing line has a green Live
        // badge, but its text says they are estimated"). "tuned" is the badge the panel already uses
        // for data that follows a live measurement without being live itself.
        row("tuned", t("provScheduleTaxiDetail", { n: this.aviationStore.scheduleTaxiCount }));
      }
      return rows;
    } else {
      const list = this.corridorStore.renderList;
      if (timelapse) {
        row("simulated", t("provTimelapseCorridorDetail", { n: list.length }));
      } else {
        const live = list.filter((c) => c.source === "gtfs_rt").length;
        const busLive = list.filter((c) => c.source === "bus_live").length;
        const busTimetable = list.filter((c) => c.source === "bus_timetable").length;
        const timetabled = list.filter((c) => c.source === "rail_timetable");
        const sim = list.length - live - busLive - busTimetable - timetabled.length;
        if (live > 0) {
          row("live", t("provLiveRailDetail", { n: live, provider: this.corridorStore.liveProvider }));
        }
        if (timetabled.length > 0) {
          row(
            "timetable",
            t("provTimetableRailDetail", { n: timetabled.length, provider: timetabled[0].provider ?? "" })
          );
        }
        if (busLive > 0) {
          row("live", t("provLiveBusDetail", { n: busLive, provider: this.corridorStore.liveProvider }));
        }
        if (busTimetable > 0) {
          row("timetable", t("provTimetableBusDetail", { n: busTimetable, provider: this.corridorStore.liveProvider }));
        }
        if (this.corridorStore.busFeedActive && list.length === 0) {
          row("none", t("provNoBusDetail"));
        }
        if (sim > 0) {
          const key =
            this.scene.domain === "transit"
              ? "provSimBusDetail"
              : this.corridorStore.liveFeedActive
                ? "provSimRailDetail"
                : /key pending/i.test(this.corridorStore.liveProvider)
                  ? "provSimRailKeyPendingDetail"
                  : /no public train positions/i.test(this.corridorStore.liveProvider)
                    ? "provSimRailNoPositionsDetail"
                    : "provSimRailDownDetail";
          row("simulated", t(key, { n: sim }));
        }
      }
    }
    const nearby = this.railNearbyLive;
    if (nearby && nearby.scene === this.scene.id) {
      row(
        nearby.live > 0 ? "live" : "none",
        t(nearby.stale ? "provNearbyBusStaleDetail" : "provNearbyBusLiveDetail", {
          n: nearby.live,
          routes: nearby.routes.join(", ") || "--",
          provider: nearby.provider,
          ago: Math.max(0, Math.round((Date.now() - Date.parse(nearby.observedAt)) / 60000)),
        })
      );
    }
    const nearbyRail = this.railNearbyRail;
    if (nearbyRail && nearbyRail.scene === this.scene.id) {
      row(
        nearbyRail.live > 0 ? "live" : "none",
        t("provNearbySubwayLiveDetail", {
          n: nearbyRail.live,
          routes: nearbyRail.routes.join(", ") || "--",
          provider: nearbyRail.provider,
        })
      );
    }
    if (this.traffic) {
      const lt = this.liveTraffic;
      if (isVolumeOnlyTraffic(lt) && lt) {
        // MLIT terms art. 5(1): the "not guaranteed by MLIT" notice must be visible wherever the data is used.
        row(
          "tuned",
          `${t("provRoadVolumeDetail", {
            provider: lt.provider,
            pct: typeof lt.volumeRatio === "number" ? Math.round(lt.volumeRatio * 100) : "--",
            ago: trafficObservedAgoMin(lt, Date.now()) ?? "--",
          })}. ${t("provRoadMlitNotice")}`
        );
      } else {
        row(
          lt?.live ? "tuned" : "simulated",
          lt?.live ? t("provRoadLiveDetail", { provider: lt.provider }) : t("provRoadCurveDetail")
        );
      }
    }
    return rows;
  }

  private formatWeatherText(): string {
    const phen = parseWeatherPhenomena(this.weather, this.wxOverride);
    const parts: string[] = [];
    if (this.weather?.tempC != null) parts.push(`${Math.round(this.weather.tempC)}°C`);
    if (this.weather?.windKt != null) parts.push(`${Math.round(this.weather.windKt)} ${t("windUnit")}`);
    if (this.isMaritimeScene() && this.weather?.waveHeightM != null) {
      const at = this.weather.marineAt ? ` @ ${this.weather.marineAt.split(" (")[0]}` : "";
      parts.push(`${this.weather.waveHeightM.toFixed(1)}m${at}`);
    }
    if (phen.tag === "snow") parts.push(t("weatherSnow"));
    else if (phen.tag === "sleet") parts.push(t("weatherSleet"));
    else if (phen.tag === "rain") parts.push(t("weatherRain"));
    else if (phen.tag === "fog") parts.push(t("weatherFog"));
    return parts.length > 0 ? parts.join(" · ") : "--";
  }

  private renderStaticHud(): void {
    this.hudTopRight.innerHTML = "";
    this.hudTopRight.appendChild(
      createControlDock({
        locale: getLang(),
        themeMode: this.timeEngine.themeMode,
        settingsActive: this.activeModal === "settings",
        labels: {
          localeAria: t("localeAria"),
          themeAria: t("themeAria"),
          themeAuto: t("themeAuto"),
          themeDay: t("themeDay"),
          themeDusk: t("themeDusk"),
          themeNight: t("themeNight"),
          zoomIn: t("zoomIn"),
          zoomOut: t("zoomOut"),
          recenter: t("resetView"),
          settings: t("settingsAria"),
        },
        onLocaleChange: (loc: Locale) => setLang(loc),
        onThemeChange: (mode: ThemeMode) => {
          this.timeEngine.themeMode = mode;
          const lighting = this.timeEngine.getLightingState();
          this.applyThemeAttribute(lighting.phase);
          this.renderStaticHud();
          if (this.activeModal === "settings") this.renderModal();
        },
        onZoomIn: () => {
          if (this.appView === "world") {
            this.worldAtlas.zoomAtScreen(1.55, this.worldAtlas.viewportW / 2, this.worldAtlas.viewportH / 2);
          } else {
            this.camera.zoomAtScreen(1.32, this.camera.viewportW / 2, this.camera.viewportH / 2);
          }
        },
        onZoomOut: () => {
          if (this.appView === "world") {
            this.worldAtlas.zoomAtScreen(0.65, this.worldAtlas.viewportW / 2, this.worldAtlas.viewportH / 2);
          } else {
            this.camera.zoomAtScreen(0.75, this.camera.viewportW / 2, this.camera.viewportH / 2);
          }
        },
        onRecenter: () => {
          if (this.appView === "world") {
            this.worldAtlas.resetView();
          } else {
            this.followingId = null;
            this.resetCameraToScene();
            this.renderVesselCard(true);
          }
        },
        onOpenSettings: () => {
          this.activeModal = this.activeModal === "settings" ? null : "settings";
          this.renderStaticHud();
          this.renderModal();
        },
      })
    );

    if (this.appView !== "world") {
      this.hudTopRight.appendChild(this.createViewControls());
    } else {
      this.compassNeedle = null;
    }

    this.fpsPillEl = null;
    if (this.renderConfig.showFps) {
      const pill = document.createElement("div");
      pill.className = "ld-fps-pill";
      pill.textContent = `${Math.round(this.measuredFps)} FPS · ${this.dpr.toFixed(1)}x`;
      this.hudTopRight.appendChild(pill);
      this.fpsPillEl = pill;
    }

    this.renderTimeBar(true);
  }

  /** Compass (click to face north again) and, for multi-level stations, the levels switch. */
  private createViewControls(): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "ld-view-controls";

    const compass = document.createElement("button");
    compass.type = "button";
    compass.className = "ld-compass";
    const compassLabel = t("compassResetAria");
    compass.setAttribute("aria-label", compassLabel);
    compass.title = compassLabel;
    compass.innerHTML =
      '<svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">' +
      '<circle cx="16" cy="16" r="14" class="ld-compass__ring"/>' +
      '<g class="ld-compass__needle"><path d="M16 4 L20 16 L12 16 Z" class="ld-compass__north"/>' +
      '<path d="M16 28 L20 16 L12 16 Z" class="ld-compass__south"/>' +
      '<text x="16" y="13.5" text-anchor="middle" class="ld-compass__n">N</text></g></svg>';
    compass.addEventListener("click", () => this.camera.resetView());
    this.compassNeedle = compass.querySelector<SVGElement>(".ld-compass__needle");
    this.compassHeading = NaN;
    row.appendChild(compass);

    const isCoarse =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;
    const hint = document.createElement("span");
    hint.className = "ld-view-controls__hint";
    hint.textContent = isCoarse ? t("gestureHintTouch") : t("gestureHintDesktop");
    row.appendChild(hint);

    if (this.levels && this.appView !== "world") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ld-levels-btn";
      const on = this.levels.target > 0.5;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", String(on));
      btn.textContent = t("levelsLabel");
      btn.title = t("levelsTitle");
      btn.addEventListener("click", () => {
        this.toggleLevels();
        const now = (this.levels?.target ?? 0) > 0.5;
        btn.classList.toggle("is-active", now);
        btn.setAttribute("aria-pressed", String(now));
      });
      row.appendChild(btn);
    }
    return row;
  }

  private toggleLevels(): void {
    if (!this.levels) return;
    this.levels.toggle();
    if (this.levels.target > 0.5) this.achievements.unlock("levels");
    this.inspect = null;
    const btn = this.hudTopRight.querySelector<HTMLButtonElement>(".ld-levels-btn");
    if (btn) {
      const on = this.levels.target > 0.5;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", String(on));
    }
  }

  private stepLevel(dir: 1 | -1): void {
    if (!this.levels) return;
    const def = this.levels.step(dir);
    this.achievements.unlock("levels");
    if (def) {
      const lowest = this.levels.levels.reduce((m, l) => Math.min(m, l.def.z), 0);
      if (def.z === lowest && lowest < 0) this.achievements.unlock("deepest");
    }
    this.toggleLevelsButtonState();
  }

  private toggleLevelsButtonState(): void {
    const btn = this.hudTopRight.querySelector<HTMLButtonElement>(".ld-levels-btn");
    if (btn && this.levels) {
      const on = this.levels.target > 0.5;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", String(on));
    }
  }

  /** Road traffic volume for the scene's local time of day, modulated by live congestion and render quality. */
  private currentDemand(): ReturnType<typeof trafficDemand> {
    const base = trafficDemand(
      this.timeEngine.getDisplayEpochMs(),
      this.scene.defaultCenter.lon,
      getRegionStyle(this.scene.region).demand
    );
    const boost = this.liveTraffic?.live ? this.liveTraffic.densityBoost : 1;
    const perfScale = this.renderConfig.trafficScale;
    return {
      ...base,
      cars: Math.min(1, base.cars * boost * perfScale),
      freight: Math.min(1, base.freight * (1 + (boost - 1) * 0.6) * perfScale),
    };
  }

  private syncCompass(): void {
    const heading = this.camera.headingDeg;
    if (!this.compassNeedle || Math.abs(heading - this.compassHeading) < 0.2) return;
    this.compassHeading = heading;
    this.compassNeedle.setAttribute("transform", `rotate(${(-heading).toFixed(1)} 16 16)`);
  }

  private drawAchievementToast(nowMs: number, night: number): void {
    const toast = this.achievements.current(nowMs);
    if (!toast) return;
    const ctx = this.ctx;
    const ui = sceneOverlay(night);
    const medal = ui.theme === "day" ? "#B4812A" : "#E0B252";
    const title = pickLocale(toast.def.title[0], toast.def.title[1]);
    const detail = `${pickLocale(toast.def.detail[0], toast.def.detail[1])} · ${this.achievements.count}/7`;
    ctx.save();
    ctx.globalAlpha = toast.alpha;
    ctx.font = SCENE_TYPE.title;
    const tw = ctx.measureText(title).width;
    ctx.font = SCENE_TYPE.detail;
    const dw = ctx.measureText(detail).width;
    const w = Math.max(tw, dw) + 44;
    const h = 44;
    const x = (this.camera.viewportW - w) / 2;
    const y = 76 - (1 - toast.alpha) * 8;
    ctx.fillStyle = ui.panel;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = medal;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // Small medal mark
    ctx.fillStyle = medal;
    ctx.beginPath();
    ctx.arc(x + 18, y + h / 2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ui.panel;
    ctx.beginPath();
    ctx.arc(x + 18, y + h / 2, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = SCENE_TYPE.title;
    ctx.fillStyle = ui.textPrimary;
    ctx.fillText(title, x + 32, y + 15);
    ctx.font = SCENE_TYPE.detail;
    ctx.fillStyle = ui.textSecondary;
    ctx.fillText(detail, x + 32, y + 30);
    ctx.restore();
  }

  /**
   * Display poses: stopped ships alongside their quay, hulls clear of land and of each other;
   * moving ships where AIS puts them unless the hull would cross land. The store keeps the raw
   * AIS positions; this returns display copies.
   */
  private alignBerthed(vessels: RenderedVessel[]): RenderedVessel[] {
    const map = this.mapLayer;
    if (!map || vessels.length === 0) return vessels;
    const stopped: ShipInput[] = [];
    const keys: string[] = [];
    const inputs = new Map<string, ShipInput>();
    for (const v of vessels) {
      const dims = getEffectiveDimensions(v);
      const input: ShipInput = {
        id: v.id,
        x: v.x,
        y: v.y,
        heading: v.heading || 0,
        length: dims.length,
        beam: dims.beam,
        sog: v.sog ?? 0,
        navStatus: v.navStatus,
      };
      inputs.set(v.id, input);
      if (isStopped(input)) {
        stopped.push(input);
        keys.push(
          `${v.id}:${Math.round(v.x / 8)}:${Math.round(v.y / 8)}:${Math.round(input.heading / 15)}:${dims.length}:${dims.beam}:${v.navStatus ?? ""}`
        );
      }
    }
    const groupKey = keys.sort().join("|");
    if (!this.berthGroup || this.berthGroup.key !== groupKey) {
      this.berthGroup = { key: groupKey, poses: map.solveVesselPoses(stopped) };
    }
    const poses = this.berthGroup.poses;
    const shore = map.shoreIndex;
    // Moving ships: the land fix for a 12 m cell and 5 degree heading bucket is computed once
    // and reused by every ship passing through it (no per-frame geometry).
    if (this.movingFix.size > 6000) this.movingFix.clear();
    const moving: ShipInput[] = [];
    const movingPoses = new Map<string, ShipPose>();
    const cellKeys: string[] = [];
    for (const v of vessels) {
      const input = inputs.get(v.id)!;
      if (isStopped(input)) continue;
      const key = `${Math.round(input.x / 12)}|${Math.round(input.y / 12)}|${Math.round(input.heading / 5)}|${input.length}|${input.beam}`;
      let fix = this.movingFix.get(key);
      if (!fix) {
        const pose = solveMoving(shore, input);
        fix = {
          key,
          dx: pose.x - input.x,
          dy: pose.y - input.y,
          heading: Math.abs(pose.heading - input.heading) > 1e-6 ? pose.heading : null,
          beam: pose.beam,
        };
        this.movingFix.set(key, fix);
      }
      moving.push(input);
      cellKeys.push(`${v.id}:${key}`);
      movingPoses.set(v.id, {
        x: input.x + fix.dx,
        y: input.y + fix.dy,
        heading: fix.heading ?? input.heading,
        how: fix.dx || fix.dy || fix.heading !== null ? "moved" : "kept",
        ...(fix.beam ? { beam: fix.beam } : {}),
      });
    }
    // Moving hulls that touch each other or a berthed ship: re-separated only when a ship
    // enters a new cell or the berths change.
    const sepKey = `${groupKey}#${cellKeys.sort().join("|")}`;
    if (!this.movingGroup || this.movingGroup.key !== sepKey) {
      const fixed = stopped.map((st) => {
        const p = poses.get(st.id)!;
        return hullObb(p.x, p.y, p.heading, st.length, p.beam ?? st.beam);
      });
      const sep = new Map(movingPoses);
      separateMoving(shore, moving, sep, fixed);
      const extra = new Map<string, { dx: number; dy: number }>();
      for (const [id, p] of sep) {
        const base = movingPoses.get(id)!;
        if (p.x !== base.x || p.y !== base.y) extra.set(id, { dx: p.x - base.x, dy: p.y - base.y });
      }
      this.movingGroup = { key: sepKey, extra };
    }
    const extra = this.movingGroup.extra;
    const posed = vessels.map((v) => {
      const input = inputs.get(v.id)!;
      const pose = isStopped(input) ? poses.get(v.id) : movingPoses.get(v.id);
      const push = extra.get(v.id);
      if (!pose || (pose.how === "kept" && !push)) return v;
      const shown: RenderedVessel = {
        ...v,
        x: pose.x + (push?.dx ?? 0),
        y: pose.y + (push?.dy ?? 0),
        heading: pose.heading,
      };
      if (pose.beam) shown.displayBeam = pose.beam;
      return shown;
    });
    return this.limitDrawScale(this.keepInLockLanes(posed), sepKey);
  }

  /**
   * Small craft are drawn larger than life far out (MIN_SHIP_PX), but only as far as the drawn
   * hull stays clear of the quay and of its neighbours. Recomputed when the poses change or the
   * zoom crosses a 25 % step (the lower edge of the step, so the limit holds across it).
   */
  private limitDrawScale(vessels: RenderedVessel[], posesKey: string): RenderedVessel[] {
    const map = this.mapLayer;
    if (!map || vessels.length === 0) return vessels;
    const step = Math.floor(Math.log(Math.max(1e-3, this.camera.zoom)) / Math.log(1.25));
    const zoom = Math.pow(1.25, step);
    const key = `${posesKey}@${step}`;
    if (!this.drawScaleGroup || this.drawScaleGroup.key !== key) {
      const ships = vessels.map((v) => {
        const d = getEffectiveDimensions(v);
        return { id: v.id, x: v.x, y: v.y, heading: v.heading || 0, length: d.length, beam: d.beam };
      });
      this.drawScaleGroup = { key, scales: drawScaleLimits(map.shoreIndex, ships, MIN_SHIP_PX / zoom) };
    }
    const scales = this.drawScaleGroup.scales;
    return vessels.map((v) => {
      const k = scales.get(v.id);
      return k === undefined ? v : { ...v, drawScale: k };
    });
  }

  /**
   * Canal scenes: ships inside a lock flight sit on their lane's axis, one hull per stretch of
   * lane (a few dot products per ship, no geometry built).
   */
  private keepInLockLanes(vessels: RenderedVessel[]): RenderedVessel[] {
    const locks = this.mapLayer?.canalLocks;
    if (!locks) return vessels;
    const fixes = locks.snapShips(
      vessels.map((v) => {
        const d = getEffectiveDimensions(v);
        return { id: v.id, x: v.x, y: v.y, heading: v.heading || 0, length: d.length, beam: v.displayBeam ?? d.beam };
      })
    );
    if (fixes.size === 0) return vessels;
    return vessels.map((v) => {
      const f = fixes.get(v.id);
      if (!f) return v;
      const out: RenderedVessel = { ...v, x: f.x, y: f.y, heading: f.heading };
      if (f.beam) out.displayBeam = f.beam;
      return out;
    });
  }

  private renderTimeBar(force = false): void {
    if (this.appView === "world") {
      if (this.lastTimeBarRenderKey !== "WORLD_HIDDEN") {
        this.lastTimeBarRenderKey = "WORLD_HIDDEN";
        this.hudBottomCenter.innerHTML = "";
        this.timeBarHandle = null;
      }
      return;
    }

    const badge = this.getBadgeState();
    const key = [
      this.timeEngine.mode,
      this.timeEngine.playing,
      this.timeEngine.speed,
      badge.variant,
      badge.label,
      getLang(),
    ].join("|");
    if (!force && key === this.lastTimeBarRenderKey) {
      if (this.timeBarHandle?.scrubber) {
        this.timeBarHandle.scrubber.setProgress(this.timeEngine.replayProgress);
      }
      if (this.timeBarHandle?.clockEl) {
        this.timeBarHandle.clockEl.textContent = `${this.timeEngine.getLocalTimeString(false)} ${this.timeEngine.tzLabel}`;
      }
      return;
    }

    this.lastTimeBarRenderKey = key;
    this.hudBottomCenter.innerHTML = "";
    this.timeBarHandle = createTimeBar({
      mode: this.timeEngine.mode,
      badgeVariant: badge.variant,
      badgeLabel: badge.label,
      playing: this.timeEngine.playing,
      progress: this.timeEngine.replayProgress,
      speed: this.timeEngine.speed,
      replayClockText: `${this.timeEngine.getLocalTimeString(false)} ${this.timeEngine.tzLabel}`,
      labels: {
        modeAria: t("modeAria"),
        live: t("modeLive"),
        replay: t("modeReplay"),
        play: t("play"),
        pause: t("pause"),
        scrubberAria: t("scrubberAria"),
        speedAria: t("speedAria"),
      },
      onModeChange: (mode) => {
        this.timeEngine.setMode(mode);
        // Replay keeps the decorative plan; live parks only what the board lists.
        this.airportMapLayer?.setLiveParking(mode !== "replay");
        if (mode === "replay" && this.isMaritimeScene()) this.feed.pushSystem("logFallbackNotice");
        if (mode === "live" && !this.liveAvailable) {
          if (this.isMaritimeScene()) void this.pollLiveAis(this.sceneLoadToken);
          else if (this.isAviationScene()) void this.pollLiveFlights(this.sceneLoadToken);
          else if (LIVE_RAIL_SCENES.has(this.scene.id)) void this.pollLiveRail(this.sceneLoadToken);
          else if (LIVE_BUS_SCENES.has(this.scene.id)) void this.pollLiveBuses(this.sceneLoadToken);
        }
        this.renderTimeBar(true);
        this.renderDynamicHud(true);
      },
      onTogglePlay: () => {
        this.timeEngine.togglePlay();
        this.renderTimeBar(true);
      },
      onSeek: (p) => {
        this.timeEngine.setProgress(p);
        if (this.timeBarHandle?.clockEl) {
          this.timeBarHandle.clockEl.textContent = `${this.timeEngine.getLocalTimeString(false)} ${this.timeEngine.tzLabel}`;
        }
      },
      onSpeedChange: (speed: ReplaySpeed) => {
        this.timeEngine.setSpeed(speed);
        this.renderTimeBar(true);
      },
    });
    this.hudBottomCenter.appendChild(this.timeBarHandle.el);
  }

  private renderWorldAtlasHud(force = false): void {
    const key = [
      "WORLD",
      getLang(),
      this.worldDomainFilter,
      this.worldSelectedId ?? "",
      this.panelCollapsed ? "C" : "E",
    ].join("|");

    if (force || key !== this.lastScenePanelRenderKey) {
      this.lastScenePanelRenderKey = key;
      const filtered =
        this.worldDomainFilter === "all"
          ? GLOBAL_SCENE_CATALOG
          : GLOBAL_SCENE_CATALOG.filter((s) => s.domain === this.worldDomainFilter);

      this.hudTopLeft.innerHTML = "";
      this.hudTopLeft.appendChild(
        createWorldAtlasPanel({
          brand: t("brand"),
          title: t("worldAtlasTitle"),
          subtitle: t("worldAtlasSubtitle"),
          backLabel: t("backToScene"),
          domainFilter: this.worldDomainFilter,
          selectedSceneId: this.worldSelectedId,
          collapsed: this.panelCollapsed,
          collapseAriaLabel: t("panelCollapse"),
          expandAriaLabel: t("panelExpand"),
          onToggleCollapse: () => this.togglePanelCollapsed(),
          domainLabels: {
            aria: t("sceneSwitcherLabel"),
            all: t("domainAll"),
            maritime: t("domainMaritime"),
            rail: t("domainRail"),
            transit: t("domainTransit"),
            aviation: t("domainAviation"),
          },
          statusLabels: {
            live: t("statusLive"),
            blueprint: t("statusBlueprint"),
          },
          regionAriaLabel: t("atlasRegionAria"),
          regions: ATLAS_REGION_PRESETS.map((r) => ({
            id: r.id,
            label: pickLocale(r.labelEn, r.labelKo),
          })),
          scenes: filtered.map((s) => ({
            id: s.id,
            domain: s.domain,
            status: s.status,
            name: pickLocale(s.nameEn, s.nameKo),
            code: s.code,
            countryCode: s.countryCode,
            summary: pickLocale(s.summaryEn, s.summaryKo),
          })),
          onBack: () => void this.enterLiveScene(this.scene.id),
          onDomainFilterChange: (domain) => {
            this.worldDomainFilter = domain;
            this.renderWorldAtlasHud(true);
          },
          onSelectRegion: (regionId) => {
            this.worldAtlas.focusRegion(regionId as AtlasRegionId);
            if (this.getViewportTier() === "mobile") this.togglePanelCollapsed(true);
          },
          onSelectScene: (id) => {
            const entry = GLOBAL_SCENE_CATALOG.find((s) => s.id === id);
            if (!entry) return;
            if (entry.status === "live" && isSceneId(entry.id)) {
              if (this.getViewportTier() === "mobile") this.panelCollapsed = true;
              void this.enterLiveScene(entry.id);
              return;
            }
            this.worldSelectedId = id;
            this.worldAtlas.focusOn(entry.coords.lon, entry.coords.lat, 24);
            if (this.getViewportTier() === "mobile") this.panelCollapsed = true;
            this.renderWorldAtlasHud(true);
          },
        })
      );
      this.syncHudLayoutClasses();
    }

    // Bottom-right card for selected global scene
    const selected = GLOBAL_SCENE_CATALOG.find((s) => s.id === this.worldSelectedId) ?? null;
    const cardKey = selected ? `WORLD_CARD|${selected.id}|${getLang()}` : "";
    if (!selected) {
      if (this.lastVesselCardRenderKey !== "") {
        this.lastVesselCardRenderKey = "";
        this.hudBottomRight.innerHTML = "";
        this.syncHudLayoutClasses();
      }
      return;
    }
    if (!force && cardKey === this.lastVesselCardRenderKey) return;
    this.lastVesselCardRenderKey = cardKey;
    this.hudBottomRight.innerHTML = "";
    this.hudBottomRight.appendChild(
      createCatalogSceneCard({
        id: selected.id,
        domain: selected.domain,
        status: selected.status,
        name: pickLocale(selected.nameEn, selected.nameKo),
        code: selected.code,
        countryCode: selected.countryCode,
        summary: pickLocale(selected.summaryEn, selected.summaryKo),
        feeds: selected.feeds,
        verticalLayers: selected.verticalLayers,
        labels: {
          statusLive: t("statusLive"),
          statusBlueprint: t("statusBlueprint"),
          feedsTitle: t("dataSources"),
          layersTitle: t("verticalLayers"),
          enterDiorama: t("enterDiorama"),
          proposeScene: t("proposeScene"),
          close: t("close"),
        },
        contributeUrl: GITHUB_CONTRIBUTE_URL,
        onEnter: () => {
          if (isSceneId(selected.id)) {
            void this.enterLiveScene(selected.id);
          }
        },
        onClose: () => {
          this.worldSelectedId = null;
          this.renderWorldAtlasHud(true);
        },
      })
    );
    this.syncHudLayoutClasses();
  }

  private renderDynamicHud(force = false): void {
    if (this.appView === "world") {
      this.monitorRoot.innerHTML = "";
      this.renderTimeBar(false);
      this.renderWorldAtlasHud(force);
      return;
    }

    const isMaritime = this.isMaritimeScene();
    const isAviation = this.isAviationScene();
    const vessels = this.vesselStore.renderList;
    const corridors = this.corridorStore.renderList;
    const flights = this.aviationStore.renderList;
    const liveDocked =
      isAviation && this.airportMapLayer?.parkingSummary().authority === "board"
        ? this.airportMapLayer.dockedAircraft()
        : [];
    const aviationCounts = isAviation ? computeAviationHudCounts(flights, liveDocked) : null;

    const totalCount = isMaritime
      ? vessels.length
      : aviationCounts
        ? aviationCounts.total
        : corridors.length;
    const activeCount = isMaritime
      ? vessels.filter((v) => (v.sog || 0) >= 0.8).length
      : aviationCounts
        ? aviationCounts.airborne
        : corridors.filter((c) => c.status !== "boarding").length;
    const stoppedCount = aviationCounts ? aviationCounts.onGround : Math.max(0, totalCount - activeCount);

    const kpiLabels = isMaritime
      ? { total: t("vesselsInView"), active: t("underway"), stopped: t("moored"), log: t("portLogTitle") }
      : isAviation
        ? { total: t("flightsInView"), active: t("flightsAirborne"), stopped: t("flightsOnGround"), log: t("aviationLogTitle") }
        : this.scene.domain === "rail"
          ? { total: t("trainsInView"), active: t("trainsRunning"), stopped: t("trainsBoarding"), log: t("railLogTitle") }
          : { total: t("busesInView"), active: t("busesRunning"), stopped: t("busesBoarding"), log: t("busLogTitle") };

    const kstFull = `${this.timeEngine.getLocalTimeString(true)} ${this.timeEngine.tzLabel}`;
    const weatherText = this.formatWeatherText();
    const topEventId = this.feed.events[0]?.id ?? "";
    const provenance = this.getProvenanceRows();
    const spottedCount = isMaritime
      ? this.vesselStore.spotted.size
      : aviationCounts
        ? aviationCounts.total
        : corridors.length;
    const scenePanelKey = [
      this.scene.id,
      this.sceneDomainFilter,
      getLang(),
      this.surfaceMode,
      this.panelCollapsed ? "C" : "E",
      totalCount,
      activeCount,
      stoppedCount,
      spottedCount,
      weatherText,
      topEventId,
      this.feed.events.length,
      provenance.map((r) => `${r.variant}:${r.detail}`).join(";"),
    ].join("|");

    if (this.surfaceMode === "explore" || force) {
      if (force || scenePanelKey !== this.lastScenePanelRenderKey) {
        const prevDetails = this.hudTopLeft.querySelector("details");
        if (prevDetails) this.logOpen = prevDetails.open;
        const prevScroll = this.hudTopLeft.querySelector(".ld-log-list")?.scrollTop ?? 0;

        this.lastScenePanelRenderKey = scenePanelKey;
        this.hudTopLeft.innerHTML = "";
        this.hudTopLeft.appendChild(
          createScenePanel({
            brand: t("brand"),
            sceneTitle: this.getSceneName(),
            sceneCode: this.scene.code,
            collapsed: this.panelCollapsed,
            collapseAriaLabel: t("panelCollapse"),
            expandAriaLabel: t("panelExpand"),
            settingsAriaLabel: t("settingsAria"),
            onToggleCollapse: () => this.togglePanelCollapsed(),
            onOpenSettings: () => {
              this.activeModal = "settings";
              this.renderStaticHud();
              this.renderModal();
            },
            scenes: SCENE_LIST.map((s) => ({
              id: s.id,
              label: this.getSceneShort(s),
              code: s.code,
              domain: s.domain,
            })),
            activeSceneId: this.scene.id,
            sceneSwitcherAriaLabel: t("sceneSwitcherLabel"),
            domainFilter: this.sceneDomainFilter,
            domainLabels: {
              all: t("domainAll"),
              maritime: t("domainMaritime"),
              rail: t("domainRail"),
              transit: t("domainTransit"),
              aviation: t("domainAviation"),
            },
            clockText: kstFull,
            weatherText,
            stats: {
              vesselsLabel: kpiLabels.total,
              vesselsCount: totalCount,
              underwayLabel: kpiLabels.active,
              underwayCount: activeCount,
              mooredLabel: kpiLabels.stopped,
              mooredCount: stoppedCount,
            },
            provenance,
            actions: {
              worldAtlasLabel: t("worldAtlas"),
              tvLabel: t("tvMode"),
              tvActive: this.surfaceMode === "monitor",
              collectionLabel: t("collection"),
              collectionCount: spottedCount,
              aboutAriaLabel: t("about"),
            },
            log: {
              title: kpiLabels.log,
              emptyText: t("portLogEmpty"),
              items: this.feed.events.slice(0, 14).map((ev) => ({
                id: ev.id,
                time: ev.time,
                text: this.feed.formatEvent(ev),
                vesselId: ev.vesselId,
              })),
              open: this.logOpen,
            },
            onSceneSelect: (sceneId) => {
              if (this.getViewportTier() === "mobile") this.panelCollapsed = true;
              void this.switchScene(sceneId);
            },
            onDomainFilterChange: (domain) => {
              this.sceneDomainFilter = domain;
              this.renderDynamicHud(true);
            },
            onOpenWorldAtlas: () => void this.openWorldAtlas(),
            onToggleTv: () => this.toggleMonitorSurface(),
            onOpenCollection: () => {
              this.activeModal = "collection";
              this.renderModal();
            },
            onOpenAbout: () => {
              this.activeModal = "about";
              this.renderModal();
            },
            onLogVesselClick: (vid) => {
              if (this.getViewportTier() === "mobile") this.togglePanelCollapsed(true);
              this.selectVessel(vid, true);
            },
          })
        );
        this.syncHudLayoutClasses();
        const nextList = this.hudTopLeft.querySelector(".ld-log-list");
        if (nextList && prevScroll > 0) nextList.scrollTop = prevScroll;
        const activeBtn = this.hudTopLeft.querySelector<HTMLElement>(".ld-scene-switcher__grid .is-active");
        if (activeBtn && typeof activeBtn.scrollIntoView === "function") {
          activeBtn.scrollIntoView({ block: "nearest" });
        }
      } else {
        const clockSpan = this.hudTopLeft.querySelector(
          ".ld-scene-panel__meta .ld-meta-item span"
        );
        if (clockSpan) clockSpan.textContent = kstFull;
      }
    }

    if (this.surfaceMode === "monitor") {
      const badge = this.getBadgeState();
      const latestEv = this.feed.events[0];
      const tickerText = latestEv
        ? `${latestEv.time}  ${this.feed.formatEvent(latestEv)}`
        : t("portLogEmpty");
      this.monitorRoot.innerHTML = "";
      this.monitorRoot.appendChild(
        createMonitorOverlay({
          clockText: kstFull,
          sceneTitle: this.getSceneName(),
          sceneCode: this.scene.code,
          badgeVariant: badge.variant,
          badgeLabel: badge.label,
          tickerText,
          stats: {
            vesselsLabel: kpiLabels.total,
            vesselsCount: totalCount,
            underwayLabel: kpiLabels.active,
            underwayCount: activeCount,
            mooredLabel: kpiLabels.stopped,
            mooredCount: stoppedCount,
          },
          labels: {
            exitTv: t("tvModeExit"),
            switchScene: t("switchScene"),
          },
          chromeIdle: this.monitorChromeIdle,
          onExitTv: () => this.toggleMonitorSurface(false),
          onSwitchScene: () => {
            const idx = SCENE_LIST.findIndex((s) => s.id === this.scene.id);
            const next = SCENE_LIST[(idx + 1) % SCENE_LIST.length];
            void this.switchScene(next.id);
          },
        })
      );
    } else {
      this.monitorRoot.innerHTML = "";
    }

    this.renderTimeBar(false);
    this.renderVesselCard(force);
  }

  private renderCorridorInspectorCard(v: RenderedCorridorVehicle, force: boolean): void {
    const key = [
      "CORRIDOR",
      v.id,
      getLang(),
      this.followingId === v.id,
      v.speedKmh,
      v.status,
      v.anchorMs != null
        ? busStatusKey({ nowMs: Date.now(), atMs: v.anchorMs, kind: v.anchorKind ?? "departure", boardMs: v.boardMs ?? 0, unloadMs: v.unloadMs ?? 0 })
        : "",
    ].join("|");
    if (!force && key === this.lastVesselCardRenderKey) return;
    this.lastVesselCardRenderKey = key;

    const statusText =
      v.status === "boarding"
        ? t("statusBoarding")
        : v.status === "approaching"
          ? t("statusApproaching")
          : t("statusRunning");

    this.hudBottomRight.innerHTML = "";
    if (v.domain === "rail") {
      const lvlText = (v.level ?? 0) === 0 ? "L0 (Surface)" : `B${Math.abs(v.level ?? -1)}`;
      this.hudBottomRight.appendChild(
        createEntityInspectorCard({
          name: pickLocale(v.name, v.nameKo ?? v.name),
          subtitle: `${v.lineCode ?? "Rail"}${v.platform ? ` · ${v.platform}` : ""}`,
          icon: "rail",
          source: this.sourceBadge(v.source as DataSourceOrigin),
          fields: [
            { term: t("vesselSpeed"), value: `${v.speedKmh} ${t("kmh")}`, icon: "speed", mono: true },
            { term: t("railLevel"), value: lvlText, icon: "layers", mono: true },
            { term: t("railCars"), value: `${v.cars ?? 8} ${t("carsUnit")}`, icon: "ruler", mono: true },
            { term: t("vesselDestination"), value: pickLocale(v.nextStation ?? "", v.nextStationKo ?? v.nextStation ?? ""), icon: "destination" },
            { term: t("railPlatform"), value: v.platform ?? "L0", icon: "harbor" },
            { term: t("railStatus"), value: statusText, icon: "live" },
            {
              term: t("provSourceTerm"),
              value:
                v.source === "gtfs_rt"
                  ? t("provLiveRailValue", { provider: this.corridorStore.liveProvider })
                  : v.source === "rail_timetable"
                    ? t("provTimetableRailValue", { provider: v.provider ?? "" })
                    : t("provSimRailValue"),
              icon: "id",
            },
          ],
          following: this.followingId === v.id,
          labels: {
            follow: t("followVessel"),
            following: t("followingVessel"),
            close: t("close"),
          },
          onToggleFollow: () => {
            this.followingId = this.followingId === v.id ? null : v.id;
            this.renderVesselCard(true);
          },
          onClose: () => {
            this.selectedId = null;
            this.followingId = null;
            this.renderVesselCard(true);
          },
        })
      );
      return;
    }

    const busStatusText =
      v.anchorMs != null
        ? t(
            busStatusKey({
              nowMs: Date.now(),
              atMs: v.anchorMs,
              kind: v.anchorKind ?? "departure",
              boardMs: v.boardMs ?? 0,
              unloadMs: v.unloadMs ?? 0,
            })
          )
        : statusText;

    const classLabel =
      v.busClass === "premium"
        ? t("busClassPremium")
        : v.busClass === "honors"
          ? t("busClassHonors")
          : v.busClass === "city"
            ? t("busClassCity")
            : v.busClass === "coach"
              ? t("busClassCoach")
              : t("busClassGeneral");

    const sourceText =
      v.source === "bus_live"
        ? t("busSourceLive", { provider: this.corridorStore.liveProvider })
        : v.source === "bus_timetable"
          ? t("busSourceTimetable", { provider: this.corridorStore.liveProvider })
          : t("provSimBusValue");
    const busFields: EntityInspectorField[] = [
      { term: t("vesselSpeed"), value: `${v.speedKmh} ${t("kmh")}`, icon: "speed", mono: true },
      { term: t("busGrade"), value: classLabel, icon: "id" },
      { term: t("busBay"), value: pickLocale(v.bay ?? "--", v.bayKo ?? v.bay ?? "--"), icon: "destination" },
      { term: t("busRoute"), value: pickLocale(v.routeName ?? "", v.routeNameKo ?? v.routeName ?? ""), icon: "track" },
      { term: t("vesselDestination"), value: pickLocale(v.destination ?? "", v.destinationKo ?? v.destination ?? ""), icon: "heading" },
    ];
    if (v.anchorMs != null) {
      busFields.push({
        term: v.anchorKind === "arrival" ? t("busArrives") : t("busDeparts"),
        value: formatUtc9Clock(v.anchorMs),
        icon: "clock",
        mono: true,
      });
    }
    if (v.locationKo) busFields.push({ term: t("busLocation"), value: v.locationKo, icon: "track" });
    busFields.push({ term: t("busStatus"), value: busStatusText, icon: "live" });
    busFields.push({ term: t("provSourceTerm"), value: sourceText, icon: "id" });

    this.hudBottomRight.appendChild(
      createEntityInspectorCard({
        name: pickLocale(v.name, v.nameKo ?? v.name),
        subtitle: [pickLocale(v.operator ?? "", v.operatorKo ?? v.operator ?? ""), pickLocale(v.bay ?? "", v.bayKo ?? v.bay ?? "")]
          .filter(Boolean)
          .join(" · "),
        icon: "bus",
        source: this.sourceBadge(v.source as DataSourceOrigin),
        fields: busFields,
        following: this.followingId === v.id,
        labels: {
          follow: t("followVessel"),
          following: t("followingVessel"),
          close: t("close"),
        },
        onToggleFollow: () => {
          this.followingId = this.followingId === v.id ? null : v.id;
          this.renderVesselCard(true);
        },
        onClose: () => {
          this.selectedId = null;
          this.followingId = null;
          this.renderVesselCard(true);
        },
      })
    );
  }

  private renderAircraftInspectorCard(ac: RenderedAircraft, force: boolean): void {
    const key = [
      "AIRCRAFT",
      ac.id,
      getLang(),
      this.followingId === ac.id,
      ac.altitudeM,
      ac.speedKt,
      ac.phase,
      ac.route?.status ?? "",
      ac.route?.estimatedIn ?? "",
      ac.route?.actualOut ?? "",
      ac.route?.gateDestination ?? "",
      ac.route?.routeSource ?? "",
    ].join("|");
    if (!force && key === this.lastVesselCardRenderKey) return;
    this.lastVesselCardRenderKey = key;

    const phaseText =
      ac.phase === "ground"
        ? t("flightPhaseGround")
        : ac.phase === "approach"
          ? t("flightPhaseApproach")
          : ac.phase === "climb"
            ? t("flightPhaseClimb")
            : t("flightPhaseCruise");

    const routeRows = describeFlightRoute(
      ac.route,
      {
        terminal: t("flightTerminal"),
        gate: t("flightGate"),
        scheduled: t("flightTimeScheduled"),
        estimated: t("flightTimeEstimated"),
        actual: t("flightTimeActual"),
        communityRouteSource: t("flightRouteSourceCommunity"),
      },
      getLang() === "ko" ? "ko-KR" : "en-GB",
      ac.registration
    );
    const routeFieldMeta: Record<FlightRouteRowId, { term: string; icon: IconName; mono?: boolean }> = {
      route: { term: t("busRoute"), icon: "track" },
      routeSource: { term: t("flightRouteSource"), icon: "info" },
      departure: { term: t("flightDeparture"), icon: "clock", mono: true },
      originGate: { term: t("flightOriginGate"), icon: "destination" },
      arrival: { term: t("flightArrival"), icon: "clock", mono: true },
      destinationGate: { term: t("flightDestinationGate"), icon: "destination" },
      status: { term: t("flightStatus"), icon: "info" },
      aircraft: { term: t("flightAircraftReg"), icon: "id", mono: true },
    };
    const routeFields = routeRows.map((row) => ({ ...routeFieldMeta[row.id], value: row.value }));
    const flightNumber = ac.route?.flightNumber;
    const subtitleParts = [ac.airline, flightNumber && flightNumber !== ac.callsign ? flightNumber : null, ac.aircraftType]
      .filter((v): v is string => Boolean(v));

    this.hudBottomRight.innerHTML = "";
    this.hudBottomRight.appendChild(
      createEntityInspectorCard({
        name: ac.source !== "simulated" ? ac.callsign : t("simulatedAircraft"),
        subtitle: subtitleParts.join(" · "),
        icon: "aviation",
        source: this.sourceBadge(ac.source),
        fields: [
          { term: t("flightAltitude"), value: ac.onGround ? "GND (0m)" : `${ac.altitudeM} m`, icon: "layers", mono: true },
          { term: t("flightGroundSpeed"), value: `${ac.speedKt} ${t("knots")}`, icon: "speed", mono: true },
          { term: t("vesselCourse"), value: `${Math.round(ac.heading)}°`, icon: "heading", mono: true },
          { term: t("flightPhase"), value: phaseText, icon: "live" },
          ...(ac.source === "simulated" && ac.runway
            ? [{ term: t("busRoute"), value: `RWY ${ac.runway}`, icon: "destination" as IconName }]
            : []),
          ...routeFields,
          {
            term: t("flightSquawk"),
            value:
              ac.source === "adsb"
                ? `${ac.icao24.toUpperCase()} · ADS-B`
                : ac.source === "schedule_taxi"
                  ? t("provScheduleTaxiValue")
                  : t("provSimAircraftValue"),
            icon: "id",
            mono: true,
          },
        ],
        following: this.followingId === ac.id,
        labels: {
          follow: t("followVessel"),
          following: t("followingVessel"),
          close: t("close"),
        },
        onToggleFollow: () => {
          this.followingId = this.followingId === ac.id ? null : ac.id;
          this.renderVesselCard(true);
        },
        onClose: () => {
          this.selectedId = null;
          this.followingId = null;
          this.renderVesselCard(true);
        },
      })
    );
  }

  private renderVesselCard(force = false): void {
    const clearCard = (): void => {
      if (this.lastVesselCardRenderKey !== "") {
        this.lastVesselCardRenderKey = "";
        this.hudBottomRight.innerHTML = "";
        this.syncHudLayoutClasses();
      }
    };
    if (this.surfaceMode === "monitor" || this.appView === "world") {
      clearCard();
      return;
    }

    if (this.isAviationScene()) {
      const ac = this.aviationStore.getById(this.selectedId);
      if (!ac) {
        clearCard();
        return;
      }
      this.renderAircraftInspectorCard(ac, force);
      this.syncHudLayoutClasses();
      return;
    }

    if (!this.isMaritimeScene()) {
      const corridor = this.corridorStore.getById(this.selectedId);
      if (!corridor) {
        clearCard();
        return;
      }
      this.renderCorridorInspectorCard(corridor, force);
      this.syncHudLayoutClasses();
      return;
    }

    const vessel = this.vesselStore.getById(this.selectedId);
    if (!vessel) {
      clearCard();
      return;
    }

    const { length, beam, cat } = getEffectiveDimensions(vessel);
    const hdg = Math.round(vessel.heading ?? 0);
    const cog = vessel.cog != null ? Math.round(vessel.cog) : hdg;
    const trackCount = vessel.track?.length ?? 0;
    const isBerthSchedule = vessel.source === "berth_schedule";
    const isFerryFeed = vessel.source === "gtfs_rt" && vessel.id.startsWith("tfnsw-");
    const key = [
      vessel.id,
      getLang(),
      this.followingId === vessel.id,
      (vessel.sog || 0).toFixed(1),
      hdg,
      cog,
      trackCount,
    ].join("|");
    if (!force && key === this.lastVesselCardRenderKey) return;
    this.lastVesselCardRenderKey = key;

    this.hudBottomRight.innerHTML = "";
    this.hudBottomRight.appendChild(
      createVesselCard({
        name: vessel.name,
        category: cat,
        categoryLabel: shipCategoryLabel(vessel.shipType),
        flagAndMmsi: isBerthSchedule
          ? `${vessel.terminal ?? ""} ${vessel.berth ?? ""}${vessel.carrier ? ` · ${vessel.carrier}` : ""}`
          : isFerryFeed
            ? `${vessel.flag || "AU"} · ${t("ferryFeedSource")}`
            : `${vessel.flag || "--"} · ${vessel.mmsi}`,
        speedText: `${(vessel.sog || 0).toFixed(1)} ${t("knots")}`,
        courseText: `${hdg}° / ${cog}°`,
        dimensionsText: `${Math.round(length)}${t("meters")} × ${Math.round(beam)}${t("meters")}`,
        destinationText: vessel.destination || t("notAvailable"),
        statusText: navStatusLabel(vessel.navStatus),
        trackText: isBerthSchedule
          ? t("berthScheduleSource")
          : isFerryFeed
            ? t("ferryFeedSource")
            : vessel.source === "replay"
              ? t("provRecordedAisValue", { time: this.formatRecordedAt() })
              : trackCount >= 2
                ? t("trackPointsCount", { n: trackCount })
                : t("aisSource"),
        source: this.sourceBadge(vessel.source),
        following: this.followingId === vessel.id,
        labels: {
          speed: t("vesselSpeed"),
          course: t("vesselCourse"),
          dimensions: t("vesselDimensions"),
          destination: isBerthSchedule ? t("vesselBerth") : t("vesselDestination"),
          status: t("vesselStatus"),
          track: isBerthSchedule || isFerryFeed || vessel.source === "replay" || trackCount < 2 ? t("vesselSource") : t("trackPoints"),
          follow: t("followVessel"),
          following: t("followingVessel"),
          close: t("close"),
        },
        onToggleFollow: () => {
          this.followingId = this.followingId === vessel.id ? null : vessel.id;
          this.renderVesselCard(true);
        },
        onClose: () => {
          this.selectedId = null;
          this.followingId = null;
          this.renderVesselCard(true);
        },
      })
    );
    this.syncHudLayoutClasses();
  }

  private renderModal(): void {
    this.modalRoot.innerHTML = "";
    if (!this.activeModal) return;

    if (this.activeModal === "settings") {
      const tierLabel =
        this.renderConfig.tier === "low"
          ? t("perfPresetLow")
          : this.renderConfig.tier === "high"
            ? t("perfPresetHigh")
            : t("perfPresetMedium");
      this.modalRoot.appendChild(
        createSettingsModal({
          title: t("settingsTitle"),
          closeLabel: t("close"),
          locale: getLang(),
          themeMode: this.timeEngine.themeMode,
          settings: this.renderSettings,
          resolved: this.renderConfig,
          liveMeterText: this.formatLivePerfMeter(),
          autoHintText: t("perfAutoHint", {
            tier: tierLabel,
            dpr: this.renderConfig.effectiveDpr.toFixed(1),
          }),
          labels: {
            localeAria: t("localeAria"),
            themeAria: t("themeAria"),
            themeAuto: t("themeAuto"),
            themeDay: t("themeDay"),
            themeDusk: t("themeDusk"),
            themeNight: t("themeNight"),
            presetLabel: t("perfPresetLabel"),
            presetAuto: t("perfPresetAuto"),
            presetLow: t("perfPresetLow"),
            presetMedium: t("perfPresetMedium"),
            presetHigh: t("perfPresetHigh"),
            resolutionLabel: t("perfResolutionLabel"),
            res1x: t("perfRes1x"),
            res15x: t("perfRes15x"),
            res2x: t("perfRes2x"),
            fpsLabel: t("perfFpsLabel"),
            fps30: t("perfFps30"),
            fps60: t("perfFps60"),
            fpsNative: t("perfFpsNative"),
            shadowsLabel: t("perfShadowsLabel"),
            trafficLabel: t("perfTrafficLabel"),
            trafficOff: t("perfTrafficOff"),
            trafficReduced: t("perfTrafficReduced"),
            trafficFull: t("perfTrafficFull"),
            ambientLabel: t("perfAmbientLabel"),
            fpsOverlayLabel: t("perfFpsOverlayLabel"),
            on: t("perfOn"),
            off: t("perfOff"),
          },
          onLocaleChange: (loc: Locale) => setLang(loc),
          onThemeChange: (mode: ThemeMode) => {
            this.timeEngine.themeMode = mode;
            const lighting = this.timeEngine.getLightingState();
            this.applyThemeAttribute(lighting.phase);
            this.renderStaticHud();
            this.renderModal();
          },
          onPresetChange: (preset: Exclude<RenderPresetId, "custom">) => {
            const next = createSettingsForPreset(
              preset,
              detectDeviceCapabilities(),
              this.renderSettings.showFps
            );
            this.applyRenderSettings(next);
          },
          onUpdateSettings: (patch) => {
            const next = applyCustomOption(this.renderSettings, patch);
            this.applyRenderSettings(next);
          },
          onClose: () => {
            this.activeModal = null;
            this.renderStaticHud();
            this.renderModal();
          },
        })
      );
      return;
    }

    if (this.activeModal === "about") {
      this.modalRoot.appendChild(
        createAboutModal({
          title: t("aboutTitle"),
          closeLabel: t("close"),
          intro: t("aboutIntro"),
          dataTitle: t("aboutDataTitle"),
          credits: [
            t("aboutMapCredit"),
            t("aboutAisCredit"),
            t("aboutAviationCredit"),
            t("aboutRailTrafficCredit"),
            t("aboutBusCredit"),
            t("aboutJpRoadCredit"),
            t("aboutWeatherCredit"),
          ],
          vtsNote: t("aboutVtsNote"),
          nextSceneNote: t("aboutNextScene"),
          githubLabel: t("aboutOpenSource"),
          githubUrl: GITHUB_URL,
          storybookLabel: t("aboutStorybook"),
          storybookUrl: STORYBOOK_URL,
          onClose: () => {
            this.activeModal = null;
            this.renderModal();
          },
        })
      );
      return;
    }

    if (this.isAviationScene()) {
      const allFlights = [...this.aviationStore.renderList].sort((a, b) => b.altitudeM - a.altitudeM);
      const dockedList =
        this.airportMapLayer?.parkingSummary().authority === "board"
          ? this.airportMapLayer.dockedStands()
          : [];
      const normId = (v: string | null | undefined) => String(v ?? "").replace(/[\s-]+/g, "").toUpperCase();
      const dockedIdSet = new Set<string>();
      const dockedRegSet = new Set<string>();
      for (const d of dockedList) {
        const i1 = normId(d.aircraft.ident);
        const i2 = normId(d.aircraft.iata);
        const rg = normId(d.aircraft.registration);
        if (i1) dockedIdSet.add(i1);
        if (i2) dockedIdSet.add(i2);
        if (rg) dockedRegSet.add(rg);
      }
      const dedupedFlights = allFlights.filter((f) => {
        if (!f.onGround) return true;
        const cs = normId(f.callsign);
        const rg = normId(f.registration);
        return !((cs && dockedIdSet.has(cs)) || (rg && dockedRegSet.has(rg)));
      });
      const filteredFlights =
        this.collectionFilter === "airborne"
          ? dedupedFlights.filter((f) => !f.onGround)
          : this.collectionFilter === "ground"
            ? dedupedFlights.filter((f) => f.onGround)
            : dedupedFlights;
      const filteredDocked = this.collectionFilter === "airborne" ? [] : dockedList;
      const totalModalCount = dedupedFlights.length + dockedList.length;

      const flightRows = filteredFlights.map((f) => {
        const routeLabel =
          typeof f.route === "string"
            ? f.route
            : f.route && (f.route.origin || f.route.destination)
              ? `${f.route.origin?.iata ?? f.route.origin?.icao ?? "?"} → ${f.route.destination?.iata ?? f.route.destination?.icao ?? "?"}`
              : "";
        return {
          id: f.id,
          name: f.source !== "simulated" ? f.callsign : t("simulatedAircraft"),
          category: "other" as const,
          categoryLabel: f.aircraftType,
          flag: routeLabel,
          lengthM: 0,
          maxSog: f.speedKt,
          icon: "aviation" as const,
          metaText: [
            f.aircraftType || "JET",
            routeLabel || (f.onGround ? t("flightPhaseGround") : t("flightPhaseCruise")),
            f.onGround ? `${Math.round(f.speedKt)} ${t("knots")}` : `${Math.round(f.altitudeM)}m`,
          ].join(" · "),
        };
      });

      const dockedRows = filteredDocked.map((d) => {
        const ac = d.aircraft;
        const gate = d.gateRef ?? ac.gate;
        const label = ac.iata ? `${ac.iata} (${ac.ident})` : ac.ident;
        const term = ac.terminal
          ? ac.terminal === "Concourse"
            ? pickLocale("Concourse", "탑승동")
            : pickLocale(`T${ac.terminal}`, `제${ac.terminal}터미널`)
          : "";
        return {
          id: d.id,
          name: `${label} · ${pickLocale(`Gate ${gate}`, `${gate}번 게이트`)}`,
          category: "other" as const,
          categoryLabel: ac.aircraftType || "",
          flag: term,
          lengthM: 0,
          maxSog: 0,
          icon: "aviation" as const,
          metaText: [ac.aircraftType, ac.registration, term, ac.status || t("flightPhaseGround")]
            .filter(Boolean)
            .join(" · "),
        };
      });

      this.modalRoot.appendChild(
        createCollectionModal({
          title: `${t("collectionTitle")} (${totalModalCount})`,
          subtitle: t("collectionSubtitle", { scene: this.getSceneName() }),
          emptyText: t("collectionEmpty"),
          closeLabel: t("close"),
          activeFilter: this.collectionFilter,
          filters: [
            { value: "all", label: t("filterAll") },
            { value: "airborne", label: t("flightsAirborne") },
            { value: "ground", label: t("flightsOnGround") },
          ],
          vessels: [...flightRows, ...dockedRows],
          onFilterChange: (next) => {
            this.collectionFilter = next;
            this.renderModal();
          },
          onSelectVessel: (fid) => {
            this.activeModal = null;
            this.renderModal();
            if (fid.startsWith("docked:")) {
              const stand = dockedList.find((d) => d.id === fid);
              if (stand) {
                this.camera.focusOn(stand.x, stand.y, Math.max(this.camera.zoom, 0.56));
              }
              return;
            }
            const target = this.aviationStore.getById(fid);
            if (target) {
              this.selectedId = target.id;
              this.camera.focusOn(target.x, target.y, Math.max(this.camera.zoom, 0.34));
              this.renderVesselCard(true);
            }
          },
          onClose: () => {
            this.activeModal = null;
            this.renderModal();
          },
        })
      );
      return;
    }

    if (!this.isMaritimeScene()) {
      const isRail = this.scene.domain === "rail";
      const allCorridors = [...this.corridorStore.renderList];
      const filtered =
        this.collectionFilter === "running"
          ? allCorridors.filter((c) => c.status !== "boarding")
          : this.collectionFilter === "boarding"
            ? allCorridors.filter((c) => c.status === "boarding")
            : allCorridors;

      this.modalRoot.appendChild(
        createCollectionModal({
          title: `${t("collectionTitle")} (${allCorridors.length})`,
          subtitle: t("collectionSubtitle", { scene: this.getSceneName() }),
          emptyText: t("collectionEmpty"),
          closeLabel: t("close"),
          activeFilter: this.collectionFilter,
          filters: [
            { value: "all", label: t("filterAll") },
            { value: "running", label: isRail ? t("trainsRunning") : t("busesRunning") },
            { value: "boarding", label: isRail ? t("trainsBoarding") : t("busesBoarding") },
          ],
          vessels: filtered.map((c) => ({
            id: c.id,
            name: pickLocale(c.name, c.nameKo ?? c.name),
            category: "other",
            categoryLabel: c.lineCode ?? pickLocale(c.operator ?? "", c.operatorKo ?? c.operator ?? ""),
            flag: c.platform ?? pickLocale(c.bay ?? "", c.bayKo ?? c.bay ?? ""),
            lengthM: 0,
            maxSog: c.speedKmh,
            icon: isRail ? "rail" : "bus",
            metaText: [
              c.lineCode ?? pickLocale(c.operator ?? "", c.operatorKo ?? c.operator ?? ""),
              c.platform ?? pickLocale(c.bay ?? "", c.bayKo ?? c.bay ?? ""),
              c.anchorMs != null
                ? t(
                    busStatusKey({
                      nowMs: Date.now(),
                      atMs: c.anchorMs,
                      kind: c.anchorKind ?? "departure",
                      boardMs: c.boardMs ?? 0,
                      unloadMs: c.unloadMs ?? 0,
                    })
                  )
                : c.status === "boarding"
                  ? t("statusBoarding")
                  : `${c.speedKmh} ${t("kmh")}`,
            ]
              .filter(Boolean)
              .join(" · "),
          })),
          onFilterChange: (next) => {
            this.collectionFilter = next;
            this.renderModal();
          },
          onSelectVessel: (cid) => {
            this.activeModal = null;
            this.renderModal();
            const target = this.corridorStore.getById(cid);
            if (target) {
              this.selectedId = target.id;
              this.camera.focusOn(target.x, target.y, Math.max(this.camera.zoom, 0.55));
              this.renderVesselCard(true);
            }
          },
          onClose: () => {
            this.activeModal = null;
            this.renderModal();
          },
        })
      );
      return;
    }

    const allSpotted = [...this.vesselStore.spotted.values()].sort(
      (a, b) => (b.length || 0) - (a.length || 0)
    );
    const filtered =
      this.collectionFilter === "all"
        ? allSpotted
        : allSpotted.filter((v) => shipCategoryKey(v.shipType) === this.collectionFilter);

    this.modalRoot.appendChild(
      createCollectionModal({
        title: `${t("collectionTitle")} (${allSpotted.length})`,
        subtitle: t("collectionSubtitle", { scene: this.getSceneName() }),
        emptyText: t("collectionEmpty"),
        closeLabel: t("close"),
        activeFilter: this.collectionFilter,
        filters: [
          { value: "all", label: t("filterAll") },
          { value: "cargo", label: t("typeCargo") },
          { value: "tanker", label: t("typeTanker") },
          { value: "passenger", label: t("typePassenger") },
          { value: "tug", label: t("typeTug") },
        ],
        vessels: filtered.map((v) => ({
          id: v.id,
          name: v.name,
          category: shipCategoryKey(v.shipType),
          categoryLabel: shipCategoryLabel(v.shipType),
          flag: v.terminal ? `${v.terminal} ${v.berth ?? ""}`.trim() : v.flag,
          lengthM: v.length,
          maxSog: v.maxSog,
        })),
        onFilterChange: (next) => {
          this.collectionFilter = next;
          this.renderModal();
        },
        onSelectVessel: (vid) => {
          this.activeModal = null;
          this.renderModal();
          this.selectVessel(vid, true);
        },
        onClose: () => {
          this.activeModal = null;
          this.renderModal();
        },
      })
    );
  }

  private selectVessel(vesselId: string, focusCamera = false): void {
    const vessel = this.vesselStore.getById(vesselId);
    if (!vessel) return;
    this.selectedId = vessel.id;
    if (focusCamera) {
      this.camera.focusOn(vessel.x, vessel.y, Math.max(this.camera.zoom, 0.34));
    }
    this.renderVesselCard(true);

    if (
      this.timeEngine.mode === "live" &&
      vessel.mmsi > 0 &&
      (!vessel.track || vessel.track.length < 2)
    ) {
      void this.aisAdapter.fetchTrack(vessel.mmsi).then((coords) => {
        if (coords) {
          this.vesselStore.attachTrack(vessel.id, coords);
          this.renderVesselCard(true);
        }
      });
    }
  }

  private toggleMonitorSurface(forceState?: boolean): void {
    const nextEnabled = forceState ?? this.surfaceMode !== "monitor";
    this.surfaceMode = nextEnabled ? "monitor" : "explore";
    document.documentElement.dataset.surface = this.surfaceMode;
    if (nextEnabled) {
      this.activeModal = null;
      this.renderModal();
      this.tvDirector.enabled = true;
      this.tvDirector.switchedAt = 0;
      this.scheduleMonitorChromeIdle();
    } else {
      this.tvDirector.stop();
      this.monitorChromeIdle = false;
      if (this.monitorIdleTimer != null) {
        window.clearTimeout(this.monitorIdleTimer);
        this.monitorIdleTimer = null;
      }
    }
    this.renderDynamicHud(true);
  }

  private scheduleMonitorChromeIdle(): void {
    this.monitorChromeIdle = false;
    if (this.monitorIdleTimer != null) window.clearTimeout(this.monitorIdleTimer);
    this.monitorIdleTimer = window.setTimeout(() => {
      if (this.surfaceMode === "monitor") {
        this.monitorChromeIdle = true;
        const overlay = this.monitorRoot.querySelector(".ld-monitor-overlay");
        overlay?.classList.add("is-chrome-idle");
      }
    }, 3000);
  }

  private bindCanvasEvents(): void {
    this.canvas.addEventListener("pointerdown", (e) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.camera.stopInertia();
      this.worldAtlas.stopInertia();

      if (this.pointers.size === 2) {
        // Second finger down: switch cleanly from panning to unified 2-finger gesture
        // (pinch + pan + twist/tilt on diorama; pinch + pan on world atlas).
        const [a, b] = [...this.pointers.values()];
        this.twoFingerGesture = new TwoFingerGestureTracker(
          a,
          b,
          performance.now(),
          this.appView !== "world"
        );
        this.dragging = false;
        this.rotating = false;
        this.draggedDist = 99;
        this.panVelocity.reset();
        this.doubleTap.reset();
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        return;
      }

      if (this.activePointerId !== null) return;
      this.activePointerId = e.pointerId;
      this.activePointerType = e.pointerType || "mouse";
      this.dragging = true;
      this.dragStart = { x: e.clientX, y: e.clientY };
      this.dragLast = { x: e.clientX, y: e.clientY };
      this.draggedDist = 0;
      this.rotating =
        this.appView !== "world" && (e.button === 2 || e.button === 1 || e.shiftKey || e.altKey);
      this.panVelocity.reset();
      this.canvas.classList.add("is-dragging");
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    });

    this.canvas.addEventListener("pointermove", (e) => {
      if (this.pointers.has(e.pointerId)) {
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (this.twoFingerGesture && this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const step = this.twoFingerGesture.update(a, b);
        const rect = this.canvas.getBoundingClientRect();
        if (step.kind === "tilt") {
          this.camera.rotateAndTiltDirect(0, step.deltaTiltDeg);
        } else if (this.appView === "world") {
          this.worldAtlas.transformAtScreen({
            prevX: step.prevX - rect.left,
            prevY: step.prevY - rect.top,
            nextX: step.nextX - rect.left,
            nextY: step.nextY - rect.top,
            scaleFactor: step.scaleFactor,
          });
        } else {
          this.followingId = null;
          if (this.surfaceMode === "monitor") this.tvDirector.stop();
          this.camera.transformAtScreen({
            prevX: step.prevX - rect.left,
            prevY: step.prevY - rect.top,
            nextX: step.nextX - rect.left,
            nextY: step.nextY - rect.top,
            scaleFactor: step.scaleFactor,
            deltaHeadingDeg: step.deltaHeadingDeg,
          });
          if (step.rotationActive) this.achievements.unlock("turn");
        }
        return;
      }

      if (this.dragging && e.pointerId === this.activePointerId) {
        const dx = e.clientX - this.dragLast.x;
        const dy = e.clientY - this.dragLast.y;
        this.dragLast = { x: e.clientX, y: e.clientY };
        this.draggedDist = Math.hypot(
          e.clientX - this.dragStart.x,
          e.clientY - this.dragStart.y
        );
        if (this.appView === "world") {
          this.panVelocity.push(dx, dy, performance.now());
          this.worldAtlas.panByScreen(dx, dy);
        } else {
          if (this.rotating) {
            // Right-button, middle-button, or Shift/Alt drag: natural 1:1 orbit & tilt.
            const { deltaHeadingDeg, deltaTiltDeg } = interpretOrbitDrag(dx, dy);
            this.camera.rotateAndTiltDirect(deltaHeadingDeg, deltaTiltDeg);
            if (Math.abs(dx) > 2) this.achievements.unlock("turn");
            return;
          }
          if (this.draggedDist > tapTolerancePx(this.activePointerType)) {
            this.followingId = null;
            if (this.surfaceMode === "monitor") this.tvDirector.stop();
          }
          this.panVelocity.push(dx, dy, performance.now());
          this.camera.panByScreen(dx, dy);
        }
        return;
      }

      // Skip hover picking for touch pointers to save CPU on mobile/tablet.
      if (e.pointerType === "touch") return;

      const rect = this.canvas.getBoundingClientRect();
      if (this.appView === "world") {
        const hit = this.worldAtlas.pick(e.clientX - rect.left, e.clientY - rect.top);
        this.worldHovered = hit;
        this.canvas.classList.toggle("is-pointer", Boolean(hit));
      } else if (this.isAviationScene()) {
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const hit = this.aircraftRenderer.pick(px, py);
        this.hoveredId = hit;
        const other = !hit && this.airportMapLayer?.pickFeature(this.camera, px, py);
        this.canvas.classList.toggle("is-pointer", Boolean(hit || other));
      } else if (!this.isMaritimeScene()) {
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const hit = this.corridorRenderer.pick(px, py);
        this.hoveredId = hit;
        const other =
          !hit &&
          (this.levels?.pickTab(px, py) ??
            this.traffic?.pick(px, py) ??
            (this.levels?.active ? null : this.urbanMapLayer?.pickFeature(this.camera, px, py)));
        this.canvas.classList.toggle("is-pointer", Boolean(hit || other));
      } else {
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const hit = this.vesselRenderer.pick(px, py);
        this.hoveredId = hit;
        const other =
          !hit &&
          (this.traffic?.pick(px, py) ??
            this.mapLayer?.pickFeature(this.camera, px, py, this.weather?.windKt ?? 0));
        this.canvas.classList.toggle("is-pointer", Boolean(hit || other));
      }
    });

    this.canvas.addEventListener("pointerup", (e) => {
      const nowMs = performance.now();
      this.pointers.delete(e.pointerId);
      if (this.twoFingerGesture) {
        const quickTap = this.pointers.size === 0 && this.twoFingerGesture.isQuickTap(nowMs);
        const tapMid = this.twoFingerGesture.midpoint;
        // Ending a two-finger gesture never counts as a single-finger click.
        if (this.pointers.size < 2) this.twoFingerGesture = null;
        this.rotating = false;
        this.panVelocity.reset();
        if (quickTap) {
          const rect = this.canvas.getBoundingClientRect();
          const mx = tapMid.x - rect.left;
          const my = tapMid.y - rect.top;
          if (this.appView === "world") {
            this.worldAtlas.zoomAtScreen(0.62, mx, my);
          } else {
            this.camera.zoomAtScreen(0.62, mx, my);
          }
        }
        if (this.pointers.size === 0) {
          this.activePointerId = null;
          this.dragging = false;
          this.canvas.classList.remove("is-dragging");
        } else {
          const rest = [...this.pointers.entries()][0];
          this.activePointerId = rest[0];
          this.dragging = true;
          this.dragLast = { x: rest[1].x, y: rest[1].y };
          this.draggedDist = 99;
        }
        return;
      }

      if (e.pointerId !== this.activePointerId) return;
      const pointerType = this.activePointerType;
      const wasClick = this.draggedDist <= tapTolerancePx(pointerType);
      const wasRotating = this.rotating;
      this.activePointerId = null;
      this.dragging = false;
      this.rotating = false;
      this.canvas.classList.remove("is-dragging");
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      if (!wasClick) {
        const reduced =
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (!wasRotating && !reduced) {
          const vel = this.panVelocity.computeVelocity(nowMs);
          if (this.appView === "world") {
            this.worldAtlas.setPanVelocity(vel.vx, vel.vy);
          } else {
            this.camera.setPanVelocity(vel.vx, vel.vy);
          }
        }
        this.panVelocity.reset();
        return;
      }
      this.panVelocity.reset();

      const rect = this.canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const isTouch = pointerType === "touch";

      if (this.appView === "world") {
        const hit = this.worldAtlas.pick(px, py, isTouch ? 8 : 0);
        if (hit?.kind === "cluster") {
          this.doubleTap.reset();
          this.worldAtlas.focusOn(hit.lon, hit.lat, hit.suggestedZoom);
          return;
        }
        if (hit?.kind === "scene") {
          this.doubleTap.reset();
          const entry = GLOBAL_SCENE_CATALOG.find((s) => s.id === hit.id);
          if (entry && entry.status === "live" && isSceneId(entry.id)) {
            void this.enterLiveScene(entry.id);
            return;
          }
          this.worldSelectedId = hit.id;
          if (entry) {
            this.worldAtlas.focusOn(entry.coords.lon, entry.coords.lat, Math.max(this.worldAtlas.zoom, 22));
          }
          this.renderWorldAtlasHud(true);
        } else {
          if (isTouch && this.doubleTap.recordTap(px, py, nowMs)) {
            this.worldAtlas.zoomAtScreen(1.85, px, py);
            return;
          }
          this.worldSelectedId = null;
          this.renderWorldAtlasHud(true);
        }
        return;
      }

      if (this.isAviationScene()) {
        const hit = this.aircraftRenderer.pick(px, py);
        if (!hit && isTouch && this.doubleTap.recordTap(px, py, nowMs)) {
          this.camera.zoomAtScreen(1.8, px, py);
          return;
        }
        this.inspect = null;
        this.inspectUntilMs = Infinity;
        this.selectedId = hit ?? null;
        if (!hit) {
          this.followingId = null;
          this.inspect = this.airportMapLayer?.pickFeature(this.camera, px, py) ?? null;
          if (this.inspect) this.achievements.unlock("surveyor");
        }
        this.renderVesselCard(true);
        return;
      }

      if (!this.isMaritimeScene()) {
        const tab = this.levels?.pickTab(px, py) ?? null;
        if (tab && this.levels) {
          this.doubleTap.reset();
          this.levels.select(tab);
          const lowest = this.levels.levels.reduce((m, l) => Math.min(m, l.def.z), 0);
          const picked = this.levels.levels.find((l) => l.def.id === tab);
          if (picked && lowest < 0 && picked.def.z === lowest) this.achievements.unlock("deepest");
          return;
        }
        const hit = this.corridorRenderer.pick(px, py);
        if (!hit && isTouch && this.doubleTap.recordTap(px, py, nowMs)) {
          this.camera.zoomAtScreen(1.8, px, py);
          return;
        }
        this.inspect = null;
        this.inspectUntilMs = Infinity;
        this.selectedId = hit ?? null;
        if (!hit) {
          this.followingId = null;
          const car = this.traffic?.pick(px, py);
          if (car) {
            const at = this.camera.screenToWorld(car.sx, car.sy);
            this.inspect = {
              title: car.label,
              detail: ["Simulated traffic, not live data", "시뮬레이션 교통(실시간 데이터 아님)"],
              x: at.wx,
              y: at.wy,
              z: 0,
            };
            this.inspectUntilMs = performance.now() + 3500;
            this.achievements.unlock("spotter");
          } else if (!this.levels?.active) {
            this.inspect = this.urbanMapLayer?.pickFeature(this.camera, px, py) ?? null;
            if (this.inspect && /^building/.test((this.inspect as { id?: string }).id ?? "")) {
              this.achievements.unlock("surveyor");
            }
          }
        }
        this.renderVesselCard(true);
        return;
      }

      const hit = this.vesselRenderer.pick(px, py);
      if (!hit && isTouch && this.doubleTap.recordTap(px, py, nowMs)) {
        this.camera.zoomAtScreen(1.8, px, py);
        return;
      }
      this.inspect = null;
      this.inspectUntilMs = Infinity;
      if (hit) {
        this.selectVessel(hit, false);
      } else {
        const car = this.traffic?.pick(px, py);
        if (car) {
          const at = this.camera.screenToWorld(car.sx, car.sy);
          this.inspect = {
            title: car.label,
            detail: ["Simulated traffic, not live data", "시뮬레이션 교통(실시간 데이터 아님)"],
            x: at.wx,
            y: at.wy,
            z: 0,
          };
          this.inspectUntilMs = performance.now() + 3500;
          this.achievements.unlock("spotter");
        } else {
          this.inspect =
            this.mapLayer?.pickFeature(this.camera, px, py, this.weather?.windKt ?? 0) ?? null;
          if (this.inspect && /^building/.test((this.inspect as { id?: string }).id ?? "")) {
            this.achievements.unlock("surveyor");
          }
        }
        this.selectedId = null;
        this.followingId = null;
        this.renderVesselCard(true);
      }
    });

    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    this.canvas.addEventListener("dblclick", (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      if (this.appView === "world") {
        if (!this.worldAtlas.pick(px, py)) {
          this.worldAtlas.zoomAtScreen(1.85, px, py);
        }
        return;
      }
      this.camera.zoomAtScreen(1.8, px, py);
    });

    this.canvas.addEventListener("pointercancel", (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.twoFingerGesture = null;
      this.panVelocity.reset();
      if (e.pointerId !== this.activePointerId) return;
      this.activePointerId = null;
      this.dragging = false;
      this.rotating = false;
      this.canvas.classList.remove("is-dragging");
    });

    // Prevent Safari macOS/iPadOS native page-zoom gesture from hijacking canvas pinch.
    const preventSafariGesture = (e: Event) => e.preventDefault();
    this.canvas.addEventListener("gesturestart", preventSafariGesture, { passive: false });
    this.canvas.addEventListener("gesturechange", preventSafariGesture, { passive: false });

    this.canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const rect = this.canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const action = interpretWheelGesture(e, this.appView !== "world");
        if (action.kind === "noop") return;
        if (action.kind === "zoom") {
          if (this.appView === "world") {
            this.worldAtlas.zoomAtScreen(action.factor, px, py);
          } else {
            this.camera.zoomAtScreen(action.factor, px, py);
          }
        } else if (action.kind === "rotate") {
          this.camera.rotateBy(action.deltaHeadingDeg);
          this.achievements.unlock("turn");
        } else if (action.kind === "tilt") {
          this.camera.tiltBy(action.deltaTiltDeg);
        }
      },
      { passive: false }
    );
  }

  private bindGlobalEvents(): void {
    window.addEventListener("resize", () => this.resizeCanvas());
    window.addEventListener("keydown", (e) => {
      const tag = (e.target as HTMLElement | null)?.tagName ?? "";
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && !this.activeModal) {
        const k = e.key.toLowerCase();
        if (this.appView === "world") {
          const panStep = 80;
          if (e.key === "ArrowLeft") this.worldAtlas.panByScreen(panStep, 0);
          else if (e.key === "ArrowRight") this.worldAtlas.panByScreen(-panStep, 0);
          else if (e.key === "ArrowUp") this.worldAtlas.panByScreen(0, panStep);
          else if (e.key === "ArrowDown") this.worldAtlas.panByScreen(0, -panStep);
          else if (k === "+" || k === "=") {
            this.worldAtlas.zoomAtScreen(1.4, this.worldAtlas.viewportW / 2, this.worldAtlas.viewportH / 2);
          } else if (k === "-") {
            this.worldAtlas.zoomAtScreen(0.72, this.worldAtlas.viewportW / 2, this.worldAtlas.viewportH / 2);
          } else if (k === "0") {
            this.worldAtlas.resetView();
          }
        } else {
          const panStep = 90;
          if (k === "q" || k === "e") this.achievements.unlock("turn");
          if (k === "l") this.toggleLevels();
          else if (k === "[") this.stepLevel(-1);
          else if (k === "]") this.stepLevel(1);
          if (k === "q") this.camera.rotateBy(-15);
          else if (k === "e") this.camera.rotateBy(15);
          else if (k === "r") this.camera.tiltBy(6);
          else if (k === "f") this.camera.tiltBy(-6);
          else if (k === "0") this.camera.resetView();
          else if (k === "+" || k === "=") {
            this.camera.zoomAtScreen(1.3, this.camera.viewportW / 2, this.camera.viewportH / 2);
          } else if (k === "-") {
            this.camera.zoomAtScreen(0.76, this.camera.viewportW / 2, this.camera.viewportH / 2);
          } else if (e.key === "ArrowLeft") {
            this.followingId = null;
            this.camera.panByScreen(panStep, 0);
          } else if (e.key === "ArrowRight") {
            this.followingId = null;
            this.camera.panByScreen(-panStep, 0);
          } else if (e.key === "ArrowUp") {
            this.followingId = null;
            this.camera.panByScreen(0, panStep);
          } else if (e.key === "ArrowDown") {
            this.followingId = null;
            this.camera.panByScreen(0, -panStep);
          }
        }
      }
      if (e.key === "Escape") {
        if (this.inspect) {
          this.inspect = null;
        } else if (this.levels && this.levels.target > 0.5 && !this.activeModal) {
          this.toggleLevels();
        } else if (this.activeModal) {
          this.activeModal = null;
          this.renderStaticHud();
          this.renderModal();
        } else if (this.appView === "world") {
          void this.enterLiveScene(this.scene.id);
        } else if (this.surfaceMode === "monitor") {
          this.toggleMonitorSurface(false);
        } else if (this.selectedId) {
          this.selectedId = null;
          this.followingId = null;
          this.renderVesselCard(true);
        }
      }
    });
    window.addEventListener("pointermove", () => {
      if (this.surfaceMode === "monitor") {
        const overlay = this.monitorRoot.querySelector(".ld-monitor-overlay");
        overlay?.classList.remove("is-chrome-idle");
        this.scheduleMonitorChromeIdle();
      }
    });
  }

  private readonly frameLoop = (nowMs: number): void => {
    setFullQuality(this.renderConfig.tier === "high");
    sharedModelSprites().beginFrame();
    StaticLayerCache.beginFrame();
    if (typeof document !== "undefined" && document.hidden) {
      this.lastFrameMs = nowMs;
      requestAnimationFrame(this.frameLoop);
      return;
    }

    const perf = this.renderConfig;
    const interacting = this.dragging || this.twoFingerGesture !== null;
    if (perf.fpsLimit > 0) {
      const minFrameMs = 1000 / perf.fpsLimit - 2;
      if (nowMs - this.lastRenderDrawMs < minFrameMs) {
        requestAnimationFrame(this.frameLoop);
        return;
      }
    }
    this.lastRenderDrawMs = nowMs;

    this.fpsFrames += 1;
    if (nowMs - this.fpsWindowStartMs >= 500) {
      this.measuredFps = (this.fpsFrames * 1000) / Math.max(1, nowMs - this.fpsWindowStartMs);
      this.fpsFrames = 0;
      this.fpsWindowStartMs = nowMs;
      if (this.fpsPillEl) {
        this.fpsPillEl.textContent = `${Math.round(this.measuredFps)} FPS · ${this.dpr.toFixed(1)}x`;
      }
      if (this.activeModal === "settings") {
        const meterEl = this.modalRoot.querySelector(".ld-settings-meter__text");
        if (meterEl) meterEl.textContent = this.formatLivePerfMeter();
      }
    }

    const dtSec = Math.min(0.1, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    const nowSec = nowMs / 1000;
    const trafficSpeed = this.liveTraffic?.live ? this.liveTraffic.speedFactor : 1;
    this.trafficClockSec += dtSec * trafficSpeed;

    const cacheOpts = {
      marginPx: perf.staticCacheMarginPx,
      minRebakeIntervalMs: perf.rebakeIntervalMs,
      interacting,
    };
    const makeShadowCast = () => {
      const raw = shadowCast(
        sunPosition(
          this.timeEngine.getDisplayEpochMs(),
          this.scene.defaultCenter.lat,
          this.scene.defaultCenter.lon
        )
      );
      return perf.shadows ? raw : { dx: raw.dx, dy: raw.dy, strength: 0 };
    };

    this.timeEngine.tick(dtSec);
    const lighting = this.timeEngine.getLightingState();
    const hudTheme =
      this.timeEngine.themeMode === "auto"
        ? resolveHudTheme(lighting.night, lighting.dusk)
        : this.timeEngine.themeMode;
    this.applyThemeAttribute(hudTheme);

    const palette = resolvePalette(lighting);
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (this.appView === "world") {
      this.worldAtlas.update(dtSec);
      this.worldAtlas.draw(this.ctx, palette, GLOBAL_SCENE_CATALOG, {
        domainFilter: this.worldDomainFilter,
        selectedId: this.worldSelectedId,
        hovered: this.worldHovered,
        nowSec,
        enterHintText: t("atlasClickToEnter"),
        zoomHintText: t("atlasClickToZoom"),
        liveLabel: t("statusLive"),
        blueprintLabel: t("statusBlueprint"),
      });
      requestAnimationFrame(this.frameLoop);
      return;
    }

    if (this.isAviationScene()) {
      const flights = this.aviationStore.update(this.timeEngine);
      if (this.followingId) {
        const target = this.aviationStore.getById(this.followingId);
        if (target) {
          this.camera.focusOn(target.x, target.y, null);
        }
      }
      this.camera.update(dtSec, prefersReducedMotion);

      if (this.airportMapLayer) {
        const airport = this.airportMapLayer;
        const cast = makeShadowCast();
        const visibleFlights = airport.safeGroundTraffic(flights);
        airport.drawBackdrop(this.ctx, this.camera, palette);
        const staticKey = [
          this.scene.id,
          Math.round(lighting.night * 24),
          Math.round(lighting.dusk * 24),
          cast.dx.toFixed(2),
          cast.dy.toFixed(2),
          perf.shadows ? "s1" : "s0",
          airport.parkedModelsReady ? "m" : "f",
          airport.gateboardKey,
          airport.landmarkModelsReady ? "lm" : "lf",
        ].join("|");
        this.staticLayer.draw(
          this.ctx,
          this.camera,
          this.dpr,
          staticKey,
          nowMs,
          (bakeCtx, bakeCamera) => airport.drawStatic(bakeCtx, bakeCamera, palette, cast, "ground"),
          cacheOpts
        );
        // Apron floodlight pools go UNDER the block layer: a terminal body covers the part of a pool that
        // stands behind it, so the glow stays on the stand side instead of painting the roofs.
        airport.drawApronPools(this.ctx, this.camera, palette);
        airport.drawParkedModels(this.ctx, this.camera, palette);
        if (perf.trafficScale > 0) {
          airport.drawGroundVehicles(this.ctx, this.camera, nowSec);
        }
        // Terminals and boarding bridges go over parked aircraft, so stands behind a pier are hidden by it.
        this.blockLayer.draw(
          this.ctx,
          this.camera,
          this.dpr,
          staticKey,
          nowMs,
          (bakeCtx, bakeCamera) => airport.drawStatic(bakeCtx, bakeCamera, palette, cast, "blocks"),
          cacheOpts
        );
        airport.drawProps(this.ctx, this.camera, palette, nowSec);
        // (pools are drawn earlier, under the block layer)
        // Place names first (off the HUD panels), so flight tags can keep off them and off the panels.
        const hudRects = hudObstacleRects(
          [this.hudTopLeft, this.hudTopRight, this.hudBottomCenter, this.hudBottomRight],
          this.camera.viewportW,
          this.camera.viewportH
        );
        const placeLabels = airport.planOverheadLabels(this.ctx, this.camera, hudRects);
        this.aircraftRenderer.draw(this.ctx, this.camera, visibleFlights, palette, cast, {
          selectedId: this.selectedId,
          hoveredId: this.hoveredId,
          nowSec,
          avoid: placeLabels.map((l) => ({
            left: l.px - l.width / 2 - 4,
            top: l.py - l.height / 2 - 3,
            right: l.px + l.width / 2 + 4,
            bottom: l.py + l.height / 2 + 3,
          })),
          obstacles: hudRects,
        });
        airport.drawOverhead(this.ctx, this.camera, palette, placeLabels);
        this.atmosphere.draw(this.ctx, this.camera, palette, this.weather, nowSec, {
          reducedMotion: prefersReducedMotion || !perf.ambientEffects,
          wxOverride: this.wxOverride,
          particleScale: perf.particleScale,
        });
        if (this.inspect) {
          if (nowMs > this.inspectUntilMs) this.inspect = null;
          else drawCallout(this.ctx, this.camera, palette, this.inspect, nowSec);
        }
        if (palette.night > 0.7) this.achievements.unlock("night");
        this.drawAchievementToast(nowMs, palette.night);
        this.syncCompass();
      }

      if (nowMs - this.lastHudSyncMs > 750) {
        this.lastHudSyncMs = nowMs;
        this.renderDynamicHud(false);
      } else if (this.timeBarHandle?.scrubber && this.timeEngine.mode === "replay") {
        this.timeBarHandle.scrubber.setProgress(this.timeEngine.replayProgress);
      }

      requestAnimationFrame(this.frameLoop);
      return;
    }

    if (!this.isMaritimeScene()) {
      const corridors = this.corridorStore.update(this.timeEngine);
      if (this.followingId) {
        const target = this.corridorStore.getById(this.followingId);
        if (target) {
          this.camera.focusOn(target.x, target.y, null);
        }
      }
      this.camera.update(dtSec, prefersReducedMotion);

      if (this.urbanMapLayer) {
        const urban = this.urbanMapLayer;
        urban.drawBackdrop(this.ctx, this.camera, palette);
        const cast = makeShadowCast();
        const staticKey = `${this.scene.id}|${Math.round(lighting.night * 24)}|${Math.round(lighting.dusk * 24)}|${cast.dx.toFixed(2)}|${cast.dy.toFixed(2)}|${perf.shadows ? "s1" : "s0"}|${urban.landmarkModelsReady ? "lm" : "lf"}`;
        this.staticLayer.draw(
          this.ctx,
          this.camera,
          this.dpr,
          staticKey,
          nowMs,
          (bakeCtx, bakeCamera) => urban.drawStatic(bakeCtx, bakeCamera, palette, cast, "ground"),
          cacheOpts
        );
        const traffic = prefersReducedMotion || perf.trafficScale === 0 ? null : this.traffic;
        const ambient = prefersReducedMotion || !perf.ambientEffects ? null : this.ambient;
        ambient?.drawCloudShadows(
          this.ctx,
          this.camera,
          palette,
          nowSec,
          this.weather?.windDir ?? null,
          this.weather?.windKt ?? null
        );
        traffic?.draw(this.ctx, this.camera, palette, this.trafficClockSec, "ground", this.currentDemand());

        const levels = this.levels;
        levels?.update(dtSec, prefersReducedMotion);
        const pulled = Boolean(levels?.active);
        const isBelow = (v: RenderedCorridorVehicle): boolean =>
          (v.level ?? 0) < 0 || levels?.levelFor(v.lineCode)?.kind === "underground";
        const isSheltered = (v: RenderedCorridorVehicle): boolean => {
          if (isBelow(v)) return false;
          for (const seg of v.carSegments.length > 0 ? v.carSegments : [{ x: v.x, y: v.y }]) {
            // A train under a glazed shed roof is redrawn so it stays visible through the glass, but a
            // train whose BODY is inside a roofed structure must not be. Measured 2026-12-11: every car
            // centre of the KTX at that corner tests `under=false` (712,580 / 717,568) while its sprite
            // clips the building, so the test is made with one vehicle half-width of slack (~12 m).
            if (urban.underBuilding(seg.x, seg.y, 6, false, 20)) return false;
            if (urban.hiddenByBuildings(this.camera, seg.x, seg.y)) return true;
          }
          return false;
        };
        const deckLift = urban.hasRaisedDecks
          ? (v: RenderedCorridorVehicle, x: number, y: number) => {
              if (isBelow(v)) return null;
              const z = urban.vehicleLift(x, y);
              return z > 0 ? { dx: 0, dy: -z * this.camera.lift * this.camera.zoom, alpha: 1 } : null;
            }
          : undefined;
        // Underground trains are NOT drawn in the ordinary view. They used to be painted here at
        // 0.3 alpha on their ground-projected coordinates, so a tunnel train surfaced as a ghost
        // crossing the river and the streets ("the only train sprite I can see is off the tracks...
        // the rest of the consist sits on the light-blue river surface... It is marked Boarding, so it
        // should be sitting in a platform track inside the hall" - Zurich review, SBB S5 Museumstrasse
        // B1, level -1). The level view still draws them on the lifted diagram, where they belong.
        const shelteredCount = corridors.filter((v) => isSheltered(v)).length;
        if (shelteredCount > 0) {
          this.corridorRenderer.draw(this.ctx, this.camera, corridors, palette, {
            selectedId: this.selectedId,
            hoveredId: this.hoveredId,
            nowSec,
            only: isSheltered,
            append: !pulled,
            skipLabels: true,
            offsetOf: deckLift,
          });
        }
        // The ground pass already paints the underground tracks under the blocks and landmarks. This
        // ghost copy exists only for the level view, where the station layers are lifted and the tracks
        // need to be redrawn on the diagram. Running it in the ordinary preview as well painted the
        // same spans twice, and the second copy was the one showing on the towers (Grand Central
        // review). `pulled` is true only while the level view is lifted.
        this.blockLayer.draw(
          this.ctx,
          this.camera,
          this.dpr,
          staticKey,
          nowMs,
          (bakeCtx, bakeCamera) => urban.drawStatic(bakeCtx, bakeCamera, palette, cast, "blocks"),
          cacheOpts
        );
        // The x-ray tracks go over the blocks, not under them. They used to be painted before the
        // block layer, so every subway line in Manhattan ran behind 3,074 building bodies and the
        // review of the road repaint measured it: "the green and blue rail track lines in pr (Park Ave
        // below Grand Central, west of MetLife) are mostly hidden under the roads now". A transit line
        // on a diagram belongs on top; the 0.55 alpha keeps it subordinate to the blocks it crosses.
        urban.drawSubwayGhost(this.ctx, this.camera, palette);
        const surfaceOnly = (v: RenderedCorridorVehicle) => !isBelow(v) && !isSheltered(v);
        const roofs = urban.hasOverTrackRoofs;
        this.corridorRenderer.draw(this.ctx, this.camera, corridors, palette, {
          selectedId: this.selectedId,
          hoveredId: this.hoveredId,
          nowSec,
          only: surfaceOnly,
          append: !pulled,
          offsetOf: deckLift,
          skipLabels: true,
        });
        urban.drawProps(this.ctx, this.camera, palette, nowSec);
        // Roofs go before the ghost subway pass. The ghost lines belong at ground level; drawn first
        // they showed through any roof that is not fully opaque and read as tracks lying on the
        // MetLife tower (Grand Central review). `trackRunsShownAtGround` already cuts the spans that
        // run under a building, so a roof painted on top covers the rest.
        if (roofs) {
          this.roofLayer.draw(
            this.ctx,
            this.camera,
            this.dpr,
            staticKey,
            nowMs,
            (bakeCtx, bakeCamera) => urban.drawStatic(bakeCtx, bakeCamera, palette, cast, "roofs"),
            cacheOpts
          );
          // A train standing at a platform inside a glazed over-track shed has to be drawn again on
          // top of that roof. `occludedByBuilding` deliberately lets an over-track hall through (it is
          // painted after the trains), so such a train travels the ordinary surface pass and the roof
          // then covers it - which is why Zurich's six platform trains could never be seen while the
          // panel reported them ("the platform roof covers almost all the tracks, and it is opaque
          // enough to hide whatever is under it"). The shed roof is glazed, so redrawing here puts the
          // train where a viewer looking into a glass shed expects it.
          if (urban.sheltersPlatforms) {
            this.corridorRenderer.draw(this.ctx, this.camera, corridors, palette, {
              selectedId: this.selectedId,
              hoveredId: this.hoveredId,
              nowSec,
              only: surfaceOnly,
              append: true,
              skipLabels: true,
              offsetOf: deckLift,
            });
          }
        }
        urban.drawOverhead(this.ctx, this.camera, palette, hudObstacleRects(
          [this.hudTopLeft, this.hudTopRight, this.hudBottomCenter, this.hudBottomRight],
          this.camera.viewportW, this.camera.viewportH
        ), staticKey);
        traffic?.draw(this.ctx, this.camera, palette, this.trafficClockSec, "deck", this.currentDemand());
        if (levels && pulled) {
          const counts = new Map<string, number>();
          for (const v of corridors) {
            const def = levels.levelFor(v.lineCode);
            if (!def) continue;
            if (Math.hypot(v.x - levels.hub[0], v.y - levels.hub[1]) > levels.radius) continue;
            counts.set(def.id, (counts.get(def.id) ?? 0) + 1);
          }
          levels.draw(this.ctx, this.camera, palette, nowSec, counts);
          this.corridorRenderer.draw(this.ctx, this.camera, corridors, palette, {
            selectedId: this.selectedId,
            hoveredId: this.hoveredId,
            nowSec,
            only: isBelow,
            append: true,
            skipLabels: true,
            offsetOf: (v, x, y) => levels.trainPlacement(this.camera, v.lineCode, x, y),
          });
        }
        this.corridorRenderer.draw(this.ctx, this.camera, corridors, palette, {
          selectedId: this.selectedId,
          hoveredId: this.hoveredId,
          nowSec,
          append: true,
          labelsOnly: true,
          // A label may only show when its vehicle can be seen. Underground trains with the station
          // preview open used to pass unconditionally, so after the ghost pass stopped repainting them
          // over the buildings their chips floated on the rooftops with no train under them (Grand
          // Central review: "the labels float over this area with no visible train"). The selected and
          // hovered vehicles stay so a click always finds its chip.
          only: (v) =>
            v.id === this.selectedId ||
            v.id === this.hoveredId ||
            (pulled
              ? true
              // An underground train with the station preview open has no body on screen: it is drawn
              // in the first underground pass, under the blocks, and the ghost pass no longer repaints
              // it. `labelHiddenByBuildings` cannot judge that either, because it tests the ground point
              // and a train in a tunnel is not inside a building's footprint. So its chip is hidden
              // unless the vehicle is selected or hovered (handled just above). Adding the level back is
              // what the level view is for.
              : !isBelow(v) && !urban.labelHiddenByBuildings(this.camera, v.x, v.y)),
          avoid: urban.lastLandmarkLabelRects,
          obstacles: hudObstacleRects(
            [this.hudTopLeft, this.hudTopRight, this.hudBottomCenter, this.hudBottomRight],
            this.camera.viewportW,
            this.camera.viewportH
          ),
          offsetOf: pulled && levels ? (v, x, y) => levels.trainPlacement(this.camera, v.lineCode, x, y) : deckLift,
        });
        this.atmosphere.draw(this.ctx, this.camera, palette, this.weather, nowSec, {
          reducedMotion: prefersReducedMotion || !perf.ambientEffects,
          wxOverride: this.wxOverride,
          particleScale: perf.particleScale,
        });
        if (this.inspect) {
          if (nowMs > this.inspectUntilMs) this.inspect = null;
          else drawCallout(this.ctx, this.camera, palette, this.inspect, nowSec);
        }
        if (palette.night > 0.7) this.achievements.unlock("night");
        this.drawAchievementToast(nowMs, palette.night);
        this.syncCompass();
      }

      if (nowMs - this.lastHudSyncMs > 750) {
        this.lastHudSyncMs = nowMs;
        this.renderDynamicHud(false);
      } else if (this.timeBarHandle?.scrubber && this.timeEngine.mode === "replay") {
        this.timeBarHandle.scrubber.setProgress(this.timeEngine.replayProgress);
      }

      requestAnimationFrame(this.frameLoop);
      return;
    }

    const vessels: RenderedVessel[] = this.alignBerthed(this.vesselStore.update(dtSec, this.timeEngine));

    if (this.surfaceMode === "monitor" && this.tvDirector.enabled) {
      const focusId = this.tvDirector.update(vessels, this.camera, this.scene);
      if (focusId) this.selectedId = focusId;
    } else if (this.followingId) {
      const target = this.vesselStore.getById(this.followingId);
      if (target) {
        this.camera.focusOn(target.x, target.y, null);
      }
    }

    this.camera.update(dtSec, prefersReducedMotion);

    if (this.mapLayer) {
      const mapLayer = this.mapLayer;
      mapLayer.drawSea(this.ctx, this.camera, palette, nowSec);
      const cast = maritimeSolarCast(makeShadowCast(), this.timeEngine.themeMode === "night");
      const cam = this.camera;
      const staticKey = [
        this.scene.id,
        Math.round(lighting.night * 24),
        Math.round(lighting.dusk * 24),
        cast.dx.toFixed(2),
        cast.dy.toFixed(2),
        perf.shadows ? "s1" : "s0",
        mapLayer.landmarkModelsReady ? "lm" : "lf",
      ].join("|");
      this.staticLayer.draw(
        this.ctx,
        cam,
        this.dpr,
        staticKey,
        nowMs,
        (bakeCtx, bakeCamera) => mapLayer.drawStatic(bakeCtx, bakeCamera, palette, cast, "ground"),
        cacheOpts
      );
      const windDir = this.weather?.windDir ?? null;
      const windKt = this.weather?.windKt ?? null;
      const traffic = prefersReducedMotion || perf.trafficScale === 0 ? null : this.traffic;
      const ambient = prefersReducedMotion || !perf.ambientEffects ? null : this.ambient;
      const clearSky = this.wxOverride
        ? /^(CLR|SKC|CAVOK|NSC)/.test(this.wxOverride)
        : this.weather?.cloudCover === 0;
      if (!clearSky) ambient?.drawCloudShadows(this.ctx, cam, palette, nowSec, windDir, windKt);
      traffic?.draw(this.ctx, cam, palette, this.trafficClockSec, "ground", this.currentDemand());
      this.vesselRenderer.draw(this.ctx, cam, vessels, palette, {
        selectedId: this.selectedId,
        hoveredId: this.hoveredId,
        nowSec,
        cast,
        // The harbour layer already knows the water polygons; a vessel whose AIS fix lands inland
        // (Singapore Strait review: "TRANSLUB and GLORY end inside the island") is not drawn.
        isWater: this.mapLayer ? (x: number, y: number) => this.mapLayer!.isWater(x, y) : undefined,
      });
      this.blockLayer.draw(
        this.ctx,
        cam,
        this.dpr,
        staticKey,
        nowMs,
        (bakeCtx, bakeCamera) => mapLayer.drawStatic(bakeCtx, bakeCamera, palette, cast, "blocks"),
        cacheOpts
      );
      ambient?.drawSmoke(this.ctx, cam, palette, nowSec, vessels, windDir, windKt);
      mapLayer.drawProps(this.ctx, cam, palette, nowSec, windKt ?? 0, cast);
      mapLayer.drawOverhead(this.ctx, cam, palette, nowSec, cast, () =>
        traffic?.draw(this.ctx, cam, palette, this.trafficClockSec, "deck", this.currentDemand()),
        hudObstacleRects(
          [this.hudTopLeft, this.hudTopRight, this.hudBottomCenter, this.hudBottomRight],
          this.camera.viewportW, this.camera.viewportH
        )
      );
      if (mapLayer.hasCableStayedBridge || mapLayer.hasHarborLandmarks) {
        this.overheadLayer.draw(
          this.ctx,
          cam,
          this.dpr,
          staticKey,
          nowMs,
          (bakeCtx, bakeCamera) => {
            mapLayer.drawCableStayedStatic(bakeCtx, bakeCamera, palette, "upper");
            mapLayer.drawHarborLandmarksStatic(bakeCtx, bakeCamera, palette, "upper");
          },
          cacheOpts
        );
        mapLayer.drawCableStayedLights(this.ctx, cam, palette, nowSec);
        mapLayer.drawHarborLandmarkLights(this.ctx, cam, palette, nowSec);
        mapLayer.drawLiftedLandmarkLabels(this.ctx, palette);
      }
      // Lock floodlights. Outside the cable-stayed/harbour-landmark block above: Panama has neither, so
      // a call placed inside it never ran (the 2026-12-11 preview showed the feature absent entirely).
      mapLayer.canalLocks?.drawLockLights(this.ctx, cam, palette, heightScaleFor(cam.zoom), nowSec);
      mapLayer.drawBeacons(this.ctx, cam, palette, nowSec);
      ambient?.drawGulls(this.ctx, cam, palette, nowSec);
      ambient?.drawBeams(this.ctx, cam, palette, nowSec, mapLayer.beamLights);
      this.atmosphere.draw(this.ctx, cam, palette, this.weather, nowSec, {
        reducedMotion: prefersReducedMotion || !perf.ambientEffects,
        wxOverride: this.wxOverride,
        particleScale: perf.particleScale,
      });
      this.vesselRenderer.drawLabels(
        this.ctx,
        palette,
        mapLayer.landmarkLabelRects.map((r) => ({ x1: r.x1 - 6, y1: r.y1 - 10, x2: r.x2 + 6, y2: r.y2 + 10 })),
        cam,
        hudObstacleRects(
          [this.hudTopLeft, this.hudTopRight, this.hudBottomCenter, this.hudBottomRight],
          cam.viewportW,
          cam.viewportH
        ).map((r) => ({ x1: r.left, y1: r.top, x2: r.right, y2: r.bottom })),
        mapLayer.craneLabelRects,
        (sx, sy) => {
          const w = cam.screenToWorld(sx, sy);
          return !mapLayer.shoreIndex.isLand(w.wx, w.wy);
        }
      );
      if (this.inspect) {
        if (nowMs > this.inspectUntilMs) this.inspect = null;
        else drawCallout(this.ctx, cam, palette, this.inspect, nowSec);
      }
      if (palette.night > 0.7) this.achievements.unlock("night");
      this.drawAchievementToast(nowMs, palette.night);
      this.syncCompass();
    }

    if (nowMs - this.lastEventObserveMs > 2200 && vessels.length > 0) {
      this.lastEventObserveMs = nowMs;
      this.feed.observe(vessels, this.timeEngine.getLocalTimeString(false), this.scene);
    }

    if (nowMs - this.lastHudSyncMs > 750) {
      this.lastHudSyncMs = nowMs;
      this.renderDynamicHud(false);
    } else if (this.timeBarHandle?.scrubber && this.timeEngine.mode === "replay") {
      this.timeBarHandle.scrubber.setProgress(this.timeEngine.replayProgress);
    }

    requestAnimationFrame(this.frameLoop);
  };
}
