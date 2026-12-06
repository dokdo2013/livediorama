import { LocalProjection } from "../core/projection";
import { DioramaCamera } from "../core/camera";
import { TimeEngine, resolveHudTheme } from "../core/time-engine";
import { VesselStore } from "../core/entities";
import { OpenWatersAisAdapter } from "../adapters/openwaters-ais";
import { loadSampleReplay } from "../adapters/replay-adapter";
import { fetchHarborWeather } from "../adapters/weather-metar";
import { resolvePalette } from "../renderer/palette";
import { HarborMapLayer } from "../renderer/map-layer";
import { VesselRenderer, getEffectiveDimensions } from "../renderer/vessel-sprites";
import { AtmosphereLayer } from "../renderer/atmosphere";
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
  isSceneId,
  SCENE_LIST,
} from "./registry";
import { HarborEventFeed, TvDirector } from "./harbor-feed";
import {
  createControlDock,
  createLoadingCover,
  createMonitorOverlay,
  createScenePanel,
  createTimeBar,
  createVesselCard,
  type TimeBarHandle,
} from "../design-system/patterns";
import { createAboutModal, createCollectionModal } from "../design-system/modals";
import type { StatusBadgeVariant } from "../design-system/primitives";
import type {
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
} from "../types/diorama";

const GITHUB_URL = "https://github.com/dokdo2013/livediorama";
const STORYBOOK_URL = "/storybook/";

function detectInitialScene(): SceneId {
  if (typeof window !== "undefined") {
    const q = new URLSearchParams(window.location.search).get("scene");
    if (isSceneId(q)) return q;
  }
  return "busan-north-port";
}

export class LiveDioramaApp {
  private readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  private readonly hudTopLeft: HTMLDivElement;
  private readonly hudTopRight: HTMLDivElement;
  private readonly hudBottomCenter: HTMLDivElement;
  private readonly hudBottomRight: HTMLDivElement;
  private readonly monitorRoot: HTMLDivElement;
  private readonly modalRoot: HTMLDivElement;
  private loadingEl: HTMLDivElement;

  private scene: SceneManifest;
  private projection: LocalProjection;
  private camera: DioramaCamera;
  private readonly timeEngine = new TimeEngine();
  private readonly vesselStore: VesselStore;
  private readonly vesselRenderer: VesselRenderer;
  private readonly atmosphere = new AtmosphereLayer();
  private readonly feed = new HarborEventFeed();
  private readonly tvDirector = new TvDirector();

  private aisAdapter: OpenWatersAisAdapter;
  private mapLayer: HarborMapLayer | null = null;
  private weather: HarborWeather | null = null;

  private selectedId: string | null = null;
  private hoveredId: string | null = null;
  private followingId: string | null = null;
  private liveAvailable = false;
  private surfaceMode: SurfaceMode = "explore";
  private activeModal: "collection" | "about" | null = null;
  private collectionFilter = "all";
  private logOpen = true;
  private currentHudTheme: ThemeName = "day";
  private monitorChromeIdle = false;
  private monitorIdleTimer: number | null = null;
  private timeBarHandle: TimeBarHandle | null = null;
  private livePollTimer: number | null = null;
  private weatherPollTimer: number | null = null;
  private sceneLoadToken = 0;

  // Pointer interaction state (preserves all Codex static-review fixes)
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
    this.scene = getSceneManifest(detectInitialScene());
    this.projection = new LocalProjection(this.scene.bbox);
    this.camera = new DioramaCamera(this.projection.worldBounds);
    this.vesselStore = new VesselStore(this.projection);
    this.vesselRenderer = new VesselRenderer(this.projection);
    this.aisAdapter = new OpenWatersAisAdapter({ bbox: this.scene.aisBbox });

    // Build stage DOM
    this.root.innerHTML = "";
    const stage = document.createElement("div");
    stage.className = "ld-stage";

    this.canvas = document.createElement("canvas");
    this.canvas.id = "diorama-canvas";
    const ctx = this.canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable");
    }
    this.ctx = ctx;
    stage.appendChild(this.canvas);

    const hud = document.createElement("div");
    hud.className = "ld-hud";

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
    document.title = `${t("brand")} · ${this.getSceneName()}`;
  }

  private applyThemeAttribute(theme: ThemeName): void {
    if (this.currentHudTheme !== theme) {
      this.currentHudTheme = theme;
    }
    if (document.documentElement.dataset.theme !== theme) {
      document.documentElement.dataset.theme = theme;
    }
  }

  private resizeCanvas(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.camera.setViewport(w, h);
  }

  private resetCameraToScene(): void {
    const center = this.projection.lonLatToWorld(
      this.scene.defaultCenter.lon,
      this.scene.defaultCenter.lat
    );
    this.camera.fitDefault(center.x, center.y, 0.88, this.scene.defaultZoomScale ?? 1.12);
  }

  async start(): Promise<void> {
    this.resizeCanvas();
    this.renderStaticHud();
    await this.loadScene(this.scene.id, false);
    this.startPolling();
    this.lastFrameMs = performance.now();
    requestAnimationFrame(this.frameLoop);
  }

  async switchScene(nextId: SceneId): Promise<void> {
    if (nextId === this.scene.id) return;
    await this.loadScene(nextId, true);
  }

  private async loadScene(sceneId: SceneId, announce: boolean): Promise<void> {
    const token = ++this.sceneLoadToken;
    this.scene = getSceneManifest(sceneId);
    this.selectedId = null;
    this.hoveredId = null;
    this.followingId = null;
    this.liveAvailable = false;

    this.updateDocumentTitle();
    this.syncSceneUrlParam();

    this.showLoading(true);

    this.projection = new LocalProjection(this.scene.bbox);
    this.camera.setWorldBounds(this.projection.worldBounds);
    this.vesselStore.resetForScene(this.projection);
    this.vesselRenderer.setProjection(this.projection);
    this.aisAdapter = new OpenWatersAisAdapter({ bbox: this.scene.aisBbox });
    this.feed.clear();

    try {
      const [mapRes, replay] = await Promise.all([
        fetch(this.scene.mapUrl),
        loadSampleReplay(this.scene.sampleReplayUrl),
      ]);
      if (token !== this.sceneLoadToken) return;
      if (!mapRes.ok) throw new Error(`Map HTTP ${mapRes.status}`);
      const mapData = (await mapRes.json()) as OsmMapData;

      this.mapLayer = new HarborMapLayer(mapData, this.projection, this.scene);
      this.vesselStore.setReplayDataset(replay.vessels);
      this.timeEngine.setRecordedAt(replay.recordedAt);
      this.weather = replay.weather;
      this.resetCameraToScene();

      if (announce) {
        this.feed.pushSystem("logSceneSwitched", { scene: this.getSceneName() });
      }
      this.feed.pushSystem("logFallbackNotice");
    } catch (err) {
      console.error("[LiveDiorama] Scene load error:", err);
    }

    if (token !== this.sceneLoadToken) return;
    this.showLoading(false);
    this.renderStaticHud();
    this.renderDynamicHud(true);

    // Fetch live AIS + weather in background
    void this.pollLiveAis(token);
    void this.pollWeather(token);
  }

  private syncSceneUrlParam(): void {
    try {
      const url = new URL(window.location.href);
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
    this.livePollTimer = window.setInterval(() => {
      void this.pollLiveAis(this.sceneLoadToken);
    }, 25_000);
    this.weatherPollTimer = window.setInterval(() => {
      void this.pollWeather(this.sceneLoadToken);
    }, 300_000);
  }

  private async pollLiveAis(token: number): Promise<void> {
    try {
      const snap = await this.aisAdapter.fetchSnapshot();
      if (token !== this.sceneLoadToken) return;
      if (snap.vessels.length > 0) {
        const wasAvailable = this.liveAvailable;
        this.liveAvailable = true;
        this.vesselStore.ingestLiveSnapshot(snap.vessels);
        if (!wasAvailable) {
          this.feed.pushSystem("logLiveConnected", { n: snap.vessels.length });
          this.renderDynamicHud(true);
        }
      }
    } catch {
      // keep replay seamlessly
    }
  }

  private async pollWeather(token: number): Promise<void> {
    const w = await fetchHarborWeather(this.scene.weatherStation, this.weather);
    if (token !== this.sceneLoadToken) return;
    if (w) {
      this.weather = w;
      this.renderDynamicHud(true);
    }
  }

  private getBadgeState(): { variant: StatusBadgeVariant; label: string } {
    if (this.timeEngine.mode === "live") {
      if (this.liveAvailable) {
        return { variant: "live", label: t("modeLiveBadge") };
      }
      return { variant: "stale", label: t("modeFallbackBadge") };
    }
    return { variant: "replay", label: t("modeReplayBadge") };
  }

  private formatWeatherText(): string {
    if (!this.weather) return "--";
    const parts: string[] = [];
    if (this.weather.tempC != null) parts.push(`${Math.round(this.weather.tempC)}°C`);
    if (this.weather.windKt != null) parts.push(`${Math.round(this.weather.windKt)} ${t("windUnit")}`);
    return parts.length > 0 ? parts.join(" · ") : "--";
  }

  private renderStaticHud(): void {
    // ControlDock (top-right)
    this.hudTopRight.innerHTML = "";
    this.hudTopRight.appendChild(
      createControlDock({
        locale: getLang(),
        themeMode: this.timeEngine.themeMode,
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
        },
        onLocaleChange: (loc: Locale) => setLang(loc),
        onThemeChange: (mode: ThemeMode) => {
          this.timeEngine.themeMode = mode;
          const lighting = this.timeEngine.getLightingState();
          this.applyThemeAttribute(lighting.phase);
          this.renderStaticHud();
        },
        onZoomIn: () =>
          this.camera.zoomAtScreen(1.32, this.camera.viewportW / 2, this.camera.viewportH / 2),
        onZoomOut: () =>
          this.camera.zoomAtScreen(0.75, this.camera.viewportW / 2, this.camera.viewportH / 2),
        onRecenter: () => {
          this.followingId = null;
          this.resetCameraToScene();
          this.renderVesselCard();
        },
      })
    );

    this.renderTimeBar(true);
  }

  private renderTimeBar(force = false): void {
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
        this.timeBarHandle.clockEl.textContent = `${this.timeEngine.getKstTimeString(false)} ${t("localTimeKst")}`;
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
      replayClockText: `${this.timeEngine.getKstTimeString(false)} ${t("localTimeKst")}`,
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
        if (mode === "live" && !this.liveAvailable) {
          void this.pollLiveAis(this.sceneLoadToken);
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
          this.timeBarHandle.clockEl.textContent = `${this.timeEngine.getKstTimeString(false)} ${t("localTimeKst")}`;
        }
      },
      onSpeedChange: (speed: ReplaySpeed) => {
        this.timeEngine.setSpeed(speed);
        this.renderTimeBar(true);
      },
    });
    this.hudBottomCenter.appendChild(this.timeBarHandle.el);
  }

  private renderDynamicHud(force = false): void {
    const vessels = this.vesselStore.renderList;
    const underwayCount = vessels.filter((v) => (v.sog || 0) >= 0.8).length;
    const mooredCount = Math.max(0, vessels.length - underwayCount);
    const kstFull = `${this.timeEngine.getKstTimeString(true)} ${t("localTimeKst")}`;

    const weatherText = this.formatWeatherText();
    const topEventId = this.feed.events[0]?.id ?? "";
    const scenePanelKey = [
      this.scene.id,
      getLang(),
      this.surfaceMode,
      vessels.length,
      underwayCount,
      mooredCount,
      this.vesselStore.spotted.size,
      weatherText,
      topEventId,
      this.feed.events.length,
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
            scenes: SCENE_LIST.map((s) => ({
              id: s.id,
              label: this.getSceneShort(s),
              code: s.code,
            })),
            activeSceneId: this.scene.id,
            sceneSwitcherAriaLabel: t("sceneSwitcherLabel"),
            clockText: kstFull,
            weatherText,
            stats: {
              vesselsLabel: t("vesselsInView"),
              vesselsCount: vessels.length,
              underwayLabel: t("underway"),
              underwayCount,
              mooredLabel: t("moored"),
              mooredCount,
            },
            actions: {
              tvLabel: t("tvMode"),
              tvActive: this.surfaceMode === "monitor",
              collectionLabel: t("collection"),
              collectionCount: this.vesselStore.spotted.size,
              aboutAriaLabel: t("about"),
            },
            log: {
              title: t("portLogTitle"),
              emptyText: t("portLogEmpty"),
              items: this.feed.events.slice(0, 14).map((ev) => ({
                id: ev.id,
                time: ev.time,
                text: this.feed.formatEvent(ev),
                vesselId: ev.vesselId,
              })),
              open: this.logOpen,
            },
            onSceneSelect: (sceneId) => void this.switchScene(sceneId),
            onToggleTv: () => this.toggleMonitorSurface(),
            onOpenCollection: () => {
              this.activeModal = "collection";
              this.renderModal();
            },
            onOpenAbout: () => {
              this.activeModal = "about";
              this.renderModal();
            },
            onLogVesselClick: (vid) => this.selectVessel(vid, true),
          })
        );
        const nextList = this.hudTopLeft.querySelector(".ld-log-list");
        if (nextList && prevScroll > 0) nextList.scrollTop = prevScroll;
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
            vesselsLabel: t("vesselsInView"),
            vesselsCount: vessels.length,
            underwayLabel: t("underway"),
            underwayCount,
            mooredLabel: t("moored"),
            mooredCount,
          },
          labels: {
            exitTv: t("tvModeExit"),
            switchScene: t("switchScene"),
          },
          chromeIdle: this.monitorChromeIdle,
          onExitTv: () => this.toggleMonitorSurface(false),
          onSwitchScene: () => {
            const nextId: SceneId =
              this.scene.id === "busan-north-port" ? "busan-new-port" : "busan-north-port";
            void this.switchScene(nextId);
          },
        })
      );
    } else {
      this.monitorRoot.innerHTML = "";
    }

    this.renderTimeBar(false);
    this.renderVesselCard();
  }

  private renderVesselCard(force = false): void {
    const vessel = this.vesselStore.getById(this.selectedId);
    if (!vessel || this.surfaceMode === "monitor") {
      if (this.lastVesselCardRenderKey !== "") {
        this.lastVesselCardRenderKey = "";
        this.hudBottomRight.innerHTML = "";
      }
      return;
    }

    const { length, beam, cat } = getEffectiveDimensions(vessel);
    const hdg = Math.round(vessel.heading ?? 0);
    const cog = vessel.cog != null ? Math.round(vessel.cog) : hdg;
    const trackCount = vessel.track?.length ?? 0;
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
        flagAndMmsi: `${vessel.flag || "--"} · ${vessel.mmsi}`,
        speedText: `${(vessel.sog || 0).toFixed(1)} ${t("knots")}`,
        courseText: `${hdg}° / ${cog}°`,
        dimensionsText: `${Math.round(length)}${t("meters")} × ${Math.round(beam)}${t("meters")}`,
        destinationText: vessel.destination || t("notAvailable"),
        statusText: navStatusLabel(vessel.navStatus),
        trackText: trackCount >= 2 ? t("trackPointsCount", { n: trackCount }) : t("notAvailable"),
        following: this.followingId === vessel.id,
        labels: {
          speed: t("vesselSpeed"),
          course: t("vesselCourse"),
          dimensions: t("vesselDimensions"),
          destination: t("vesselDestination"),
          status: t("vesselStatus"),
          track: t("trackPoints"),
          follow: t("followVessel"),
          following: t("followingVessel"),
          close: t("close"),
        },
        onToggleFollow: () => {
          this.followingId = this.followingId === vessel.id ? null : vessel.id;
          this.renderVesselCard();
        },
        onClose: () => {
          this.selectedId = null;
          this.followingId = null;
          this.renderVesselCard();
        },
      })
    );
  }

  private renderModal(): void {
    this.modalRoot.innerHTML = "";
    if (!this.activeModal) return;

    if (this.activeModal === "about") {
      this.modalRoot.appendChild(
        createAboutModal({
          title: t("aboutTitle"),
          closeLabel: t("close"),
          intro: t("aboutIntro"),
          dataTitle: t("aboutDataTitle"),
          credits: [t("aboutMapCredit"), t("aboutAisCredit"), t("aboutWeatherCredit")],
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
          flag: v.flag,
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
    this.renderVesselCard();

    if (this.timeEngine.mode === "live" && (!vessel.track || vessel.track.length < 2)) {
      void this.aisAdapter.fetchTrack(vessel.mmsi).then((coords) => {
        if (coords) {
          this.vesselStore.attachTrack(vessel.id, coords);
          this.renderVesselCard();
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
      if (this.activePointerId !== null) return;
      this.activePointerId = e.pointerId;
      this.dragging = true;
      this.dragStart = { x: e.clientX, y: e.clientY };
      this.dragLast = { x: e.clientX, y: e.clientY };
      this.draggedDist = 0;
      this.canvas.classList.add("is-dragging");
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic events
      }
    });

    this.canvas.addEventListener("pointermove", (e) => {
      if (this.dragging && e.pointerId === this.activePointerId) {
        const dx = e.clientX - this.dragLast.x;
        const dy = e.clientY - this.dragLast.y;
        this.dragLast = { x: e.clientX, y: e.clientY };
        this.draggedDist = Math.hypot(
          e.clientX - this.dragStart.x,
          e.clientY - this.dragStart.y
        );
        if (this.draggedDist > 5) {
          this.followingId = null;
          if (this.surfaceMode === "monitor") this.tvDirector.stop();
        }
        this.camera.panByScreen(dx, dy);
        return;
      }

      const rect = this.canvas.getBoundingClientRect();
      const hit = this.vesselRenderer.pick(e.clientX - rect.left, e.clientY - rect.top);
      this.hoveredId = hit;
      this.canvas.classList.toggle("is-pointer", Boolean(hit));
    });

    this.canvas.addEventListener("pointerup", (e) => {
      if (e.pointerId !== this.activePointerId) return;
      const wasClick = this.draggedDist <= 5;
      this.activePointerId = null;
      this.dragging = false;
      this.canvas.classList.remove("is-dragging");
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      if (wasClick) {
        const rect = this.canvas.getBoundingClientRect();
        const hit = this.vesselRenderer.pick(e.clientX - rect.left, e.clientY - rect.top);
        if (hit) {
          this.selectVessel(hit, false);
        } else {
          this.selectedId = null;
          this.followingId = null;
          this.renderVesselCard();
        }
      }
    });

    this.canvas.addEventListener("pointercancel", (e) => {
      if (e.pointerId !== this.activePointerId) return;
      this.activePointerId = null;
      this.dragging = false;
      this.canvas.classList.remove("is-dragging");
    });

    this.canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const rect = this.canvas.getBoundingClientRect();
        const factor = e.deltaY < 0 ? 1.15 : 0.87;
        this.camera.zoomAtScreen(factor, e.clientX - rect.left, e.clientY - rect.top);
      },
      { passive: false }
    );
  }

  private bindGlobalEvents(): void {
    window.addEventListener("resize", () => this.resizeCanvas());
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (this.activeModal) {
          this.activeModal = null;
          this.renderModal();
        } else if (this.surfaceMode === "monitor") {
          this.toggleMonitorSurface(false);
        } else if (this.selectedId) {
          this.selectedId = null;
          this.followingId = null;
          this.renderVesselCard();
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
    const dtSec = Math.min(0.1, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    const nowSec = nowMs / 1000;

    this.timeEngine.tick(dtSec);
    const lighting = this.timeEngine.getLightingState();
    const hudTheme =
      this.timeEngine.themeMode === "auto"
        ? resolveHudTheme(lighting.night, lighting.dusk)
        : this.timeEngine.themeMode;
    this.applyThemeAttribute(hudTheme);

    const palette = resolvePalette(lighting);
    const vessels: RenderedVessel[] = this.vesselStore.update(dtSec, this.timeEngine);

    if (this.surfaceMode === "monitor" && this.tvDirector.enabled) {
      const focusId = this.tvDirector.update(vessels, this.camera, this.scene);
      if (focusId) this.selectedId = focusId;
    } else if (this.followingId) {
      const target = this.vesselStore.getById(this.followingId);
      if (target) {
        this.camera.focusOn(target.x, target.y, null);
      }
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.camera.update(dtSec, prefersReducedMotion);

    if (this.mapLayer) {
      this.mapLayer.drawSea(this.ctx, this.camera, palette, nowSec);
      this.mapLayer.drawBaseTerrain(this.ctx, this.camera, palette);
      this.vesselRenderer.draw(this.ctx, this.camera, vessels, palette, {
        selectedId: this.selectedId,
        hoveredId: this.hoveredId,
        nowSec,
      });
      this.mapLayer.drawOverhead(this.ctx, this.camera, palette, nowSec);
      this.atmosphere.draw(this.ctx, this.camera, palette, this.weather, nowSec);
    }

    if (nowMs - this.lastEventObserveMs > 2200 && vessels.length > 0) {
      this.lastEventObserveMs = nowMs;
      this.feed.observe(vessels, this.timeEngine.getKstTimeString(false), this.scene);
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
