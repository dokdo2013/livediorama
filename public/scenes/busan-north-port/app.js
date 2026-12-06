import { OpenWatersAisAdapter } from "../../adapters/openwaters-ais.js";
import { loadSampleReplay } from "../../adapters/replay-adapter.js";
import { fetchHarborWeather } from "../../adapters/weather-metar.js";
import { DioramaCamera } from "../../core/camera.js";
import { VesselStore } from "../../core/entities.js";
import { LocalProjection } from "../../core/projection.js";
import { TimeEngine } from "../../core/time-engine.js";
import {
  getLang,
  navStatusLabel,
  onLangChange,
  setLang,
  shipCategoryKey,
  shipCategoryLabel,
  t,
} from "../../i18n/index.js";
import { AtmosphereLayer } from "../../renderer/atmosphere.js";
import { HarborMapLayer } from "../../renderer/map-layer.js";
import { resolvePalette } from "../../renderer/palette.js";
import { getEffectiveDimensions, VesselRenderer } from "../../renderer/vessel-sprites.js";
import {
  BUSAN_NORTH_PORT_SCENE,
  classifyHarborZone,
  HarborEventFeed,
  TvDirector,
} from "./scene.js";

const $ = (id) => document.getElementById(id);

class LiveDioramaApp {
  constructor() {
    this.canvas = $("diorama-canvas");
    this.ctx = this.canvas.getContext("2d");

    this.projection = new LocalProjection(BUSAN_NORTH_PORT_SCENE.bbox);
    this.camera = new DioramaCamera(this.projection.worldBounds, {
      minZoom: 0.09,
      maxZoom: 2.4,
    });
    this.timeEngine = new TimeEngine();
    this.vessels = new VesselStore(this.projection);
    this.aisAdapter = new OpenWatersAisAdapter({
      bbox: BUSAN_NORTH_PORT_SCENE.aisBbox,
      maxAge: "2h",
    });
    this.eventFeed = new HarborEventFeed();
    this.tvDirector = new TvDirector();
    this.atmosphere = new AtmosphereLayer();
    this.vesselRenderer = new VesselRenderer(this.projection);
    this.mapLayer = null;

    this.weather = null;
    this.selectedId = null;
    this.hoveredId = null;
    this.followingId = null;
    this.liveAvailable = false;
    this.livePollTimer = null;
    this.collectionFilter = "all";
    this.lastUiSync = 0;

    this.dragging = false;
    this.activePointerId = null;
    this.dragMoved = false;
    this.dragStart = { x: 0, y: 0 };
    this.lastPointer = { x: 0, y: 0 };
  }

  async init() {
    document.documentElement.lang = getLang();
    this.resizeCanvas();
    window.addEventListener("resize", () => this.resizeCanvas());

    this.bindControls();
    this.bindPointer();
    onLangChange(() => this.refreshI18n());
    this.refreshI18n();

    // Load OSM map geometry and recorded real 6h replay in parallel
    const [mapRes, replayData] = await Promise.all([
      fetch(BUSAN_NORTH_PORT_SCENE.mapUrl).then((r) => r.json()),
      loadSampleReplay(BUSAN_NORTH_PORT_SCENE.sampleReplayUrl),
    ]);

    this.mapLayer = new HarborMapLayer(mapRes, this.projection);
    this.vessels.setReplayDataset(replayData.vessels);
    this.timeEngine.setRecordedAt(replayData.recordedAt);
    this.weather = replayData.weather;

    const center = this.projection.lonLatToWorld(
      BUSAN_NORTH_PORT_SCENE.defaultCenter.lon,
      BUSAN_NORTH_PORT_SCENE.defaultCenter.lat
    );
    this.camera.fitDefault(center.x, center.y, 0.9);

    // Check URL query for initial mode (?mode=replay or ?mode=live)
    const params = new URLSearchParams(window.location.search);
    const reqMode = params.get("mode");

    // Attempt live AIS connection immediately; gracefully fall back to recorded 6h replay
    await this.tryConnectLive(reqMode === "replay");

    // Refresh live METAR weather in background
    fetchHarborWeather(BUSAN_NORTH_PORT_SCENE.weatherStation, this.weather).then((w) => {
      if (w) {
        this.weather = w;
        this.renderStats();
      }
    });

    // Reveal the diorama smoothly
    const cover = $("loading-cover");
    if (cover) {
      cover.classList.add("fade-out");
      setTimeout(() => cover.remove(), 600);
    }

    this.renderStats();
    this.renderEventLog();
    this.startLoop();
  }

  async tryConnectLive(preferReplay = false) {
    try {
      const snap = await this.aisAdapter.fetchSnapshot();
      if (snap.vessels.length > 0) {
        this.liveAvailable = true;
        this.vessels.ingestLiveSnapshot(snap.vessels);
        if (!preferReplay) {
          this.timeEngine.setMode("live");
          this.eventFeed.pushSystem("logLiveConnected", { n: snap.vessels.length });
        } else {
          this.timeEngine.setMode("replay");
          this.eventFeed.pushSystem("logFallbackNotice");
        }
        this.scheduleLivePolling();
        this.syncModeUi();
        return;
      }
    } catch {
      // Fallback to recorded real 6h replay
    }
    this.liveAvailable = false;
    this.timeEngine.setMode("replay");
    this.eventFeed.pushSystem("logFallbackNotice");
    this.syncModeUi();
  }

  scheduleLivePolling() {
    if (this.livePollTimer) clearInterval(this.livePollTimer);
    this.livePollTimer = setInterval(async () => {
      if (this.timeEngine.mode !== "live") return;
      try {
        const snap = await this.aisAdapter.fetchSnapshot();
        if (snap.vessels.length > 0) {
          this.liveAvailable = true;
          this.vessels.ingestLiveSnapshot(snap.vessels);
        }
      } catch {
        // Keep last good live snapshot smoothly
      }
    }, 25000);
  }

  resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.camera.setViewport(w, h);
  }

  bindControls() {
    // Language toggle (EN default / KO)
    $("lang-en").addEventListener("click", () => setLang("en"));
    $("lang-ko").addEventListener("click", () => setLang("ko"));

    // Mode toggle (Live / 6h Timelapse)
    $("btn-mode-live").addEventListener("click", async () => {
      this.timeEngine.setMode("live");
      this.syncModeUi();
      if (!this.liveAvailable || this.vessels.liveVessels.size === 0) {
        await this.tryConnectLive(false);
      }
    });
    $("btn-mode-replay").addEventListener("click", () => {
      this.timeEngine.setMode("replay");
      this.syncModeUi();
    });

    // Replay transport
    $("btn-play-pause").addEventListener("click", () => {
      this.timeEngine.togglePlay();
      this.syncModeUi();
    });
    $("replay-speed").addEventListener("change", (e) => {
      this.timeEngine.setSpeed(Number(e.target.value));
    });
    $("replay-scrubber").addEventListener("input", (e) => {
      this.timeEngine.setProgress(Number(e.target.value) / 1000);
    });

    // Theme controls
    document.querySelectorAll("[data-theme]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.timeEngine.themeMode = btn.dataset.theme;
        this.syncThemeButtons();
      });
    });

    // TV Mode
    $("btn-tv").addEventListener("click", () => {
      const on = this.tvDirector.toggle();
      if (on) this.followingId = null;
      this.syncModeUi();
    });

    // Collection drawer
    $("btn-collection").addEventListener("click", () => this.openModal("collection-modal"));
    $("btn-collection-close").addEventListener("click", () => this.closeModal("collection-modal"));

    // About modal
    $("btn-about").addEventListener("click", () => this.openModal("about-modal"));
    $("btn-about-close").addEventListener("click", () => this.closeModal("about-modal"));

    // Close modals on backdrop click
    document.querySelectorAll(".modal-backdrop").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.target === el) el.hidden = true;
      });
    });

    // Zoom & reset
    $("btn-zoom-in").addEventListener("click", () =>
      this.camera.zoomAtScreen(1.32, this.camera.viewportW / 2, this.camera.viewportH / 2)
    );
    $("btn-zoom-out").addEventListener("click", () =>
      this.camera.zoomAtScreen(0.76, this.camera.viewportW / 2, this.camera.viewportH / 2)
    );
    $("btn-reset-view").addEventListener("click", () => {
      this.tvDirector.stop();
      this.followingId = null;
      const center = this.projection.lonLatToWorld(
        BUSAN_NORTH_PORT_SCENE.defaultCenter.lon,
        BUSAN_NORTH_PORT_SCENE.defaultCenter.lat
      );
      this.camera.fitDefault(center.x, center.y, 0.9);
      this.syncModeUi();
    });

    // Vessel detail card actions
    $("vessel-close").addEventListener("click", () => {
      this.selectedId = null;
      this.followingId = null;
      $("vessel-card").hidden = true;
    });
    $("vessel-follow").addEventListener("click", () => {
      if (!this.selectedId) return;
      this.tvDirector.stop();
      this.followingId = this.followingId === this.selectedId ? null : this.selectedId;
      this.syncModeUi();
      this.renderVesselCard();
    });

    // Collection category filter buttons
    document.querySelectorAll("[data-cat-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.collectionFilter = btn.dataset.catFilter;
        document
          .querySelectorAll("[data-cat-filter]")
          .forEach((b) => b.classList.toggle("active", b === btn));
        this.renderCollection();
      });
    });

    // Keyboard shortcuts
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        $("collection-modal").hidden = true;
        $("about-modal").hidden = true;
        this.selectedId = null;
        this.followingId = null;
        $("vessel-card").hidden = true;
      } else if (e.key === " " && this.timeEngine.mode === "replay") {
        e.preventDefault();
        this.timeEngine.togglePlay();
        this.syncModeUi();
      }
    });
  }

  bindPointer() {
    this.canvas.addEventListener("pointerdown", (e) => {
      if (this.dragging) return;
      this.dragging = true;
      this.activePointerId = e.pointerId;
      this.dragMoved = false;
      this.dragStart = { x: e.clientX, y: e.clientY };
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture(e.pointerId);
      this.canvas.classList.add("dragging");
    });

    this.canvas.addEventListener("pointermove", (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (this.dragging) {
        if (e.pointerId !== this.activePointerId) return;
        const dx = e.clientX - this.lastPointer.x;
        const dy = e.clientY - this.lastPointer.y;
        const totalDist = Math.hypot(e.clientX - this.dragStart.x, e.clientY - this.dragStart.y);
        if (totalDist > 5) {
          this.dragMoved = true;
          this.tvDirector.stop();
          this.followingId = null;
          this.syncModeUi();
        }
        this.camera.panByScreen(dx, dy);
        this.lastPointer = { x: e.clientX, y: e.clientY };
      } else {
        const picked = this.vesselRenderer.pick(sx, sy);
        this.hoveredId = picked;
        this.canvas.classList.toggle("clickable", Boolean(picked));
      }
    });

    this.canvas.addEventListener("pointerup", (e) => {
      if (!this.dragging || e.pointerId !== this.activePointerId) return;
      this.dragging = false;
      this.activePointerId = null;
      this.canvas.classList.remove("dragging");
      if (!this.dragMoved) {
        const rect = this.canvas.getBoundingClientRect();
        const picked = this.vesselRenderer.pick(e.clientX - rect.left, e.clientY - rect.top);
        if (picked) {
          this.selectVessel(picked, false);
        } else {
          this.selectedId = null;
          this.followingId = null;
          $("vessel-card").hidden = true;
        }
      }
    });

    this.canvas.addEventListener("pointercancel", (e) => {
      if (!this.dragging || e.pointerId !== this.activePointerId) return;
      this.dragging = false;
      this.activePointerId = null;
      this.canvas.classList.remove("dragging");
    });

    this.canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const rect = this.canvas.getBoundingClientRect();
        const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
        this.camera.zoomAtScreen(factor, e.clientX - rect.left, e.clientY - rect.top);
      },
      { passive: false }
    );
  }

  async selectVessel(id, flyTo = true) {
    this.selectedId = id;
    const v = this.vessels.getById(id);
    if (v && flyTo) {
      this.camera.focusOn(v.x, v.y, Math.max(this.camera.zoom, 0.34));
    }
    this.renderVesselCard();

    // In live mode, lazily fetch the vessel's real 6h track if not yet loaded
    if (v && this.timeEngine.mode === "live" && (!v.track || v.track.length < 2)) {
      const coords = await this.aisAdapter.fetchTrack(v.mmsi, "6h");
      if (coords) {
        this.vessels.attachTrack(v.id, coords);
        this.renderVesselCard();
      }
    }
  }

  openModal(id) {
    if (id === "collection-modal") this.renderCollection();
    $(id).hidden = false;
  }

  closeModal(id) {
    $(id).hidden = true;
  }

  refreshI18n() {
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    const lang = getLang();
    $("lang-en").classList.toggle("active", lang === "en");
    $("lang-ko").classList.toggle("active", lang === "ko");
    document.title = `${t("brand")} · ${t("sceneTitle")}`;
    this.syncModeUi();
    this.syncThemeButtons();
    this.renderStats();
    this.renderEventLog();
    this.renderVesselCard();
    if (!$("collection-modal").hidden) this.renderCollection();
  }

  syncThemeButtons() {
    document.querySelectorAll("[data-theme]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.theme === this.timeEngine.themeMode);
    });
  }

  syncModeUi() {
    const isLive = this.timeEngine.mode === "live";
    $("btn-mode-live").classList.toggle("active", isLive);
    $("btn-mode-replay").classList.toggle("active", !isLive);
    $("replay-controls").hidden = isLive;

    const badge = $("live-badge");
    badge.textContent = isLive
      ? t("modeLiveBadge")
      : this.liveAvailable
        ? t("modeReplayBadge")
        : t("modeFallbackBadge");
    badge.classList.toggle("is-live", isLive);

    $("btn-play-pause").textContent = this.timeEngine.playing ? `⏸ ${t("pause")}` : `▶ ${t("play")}`;
    $("btn-tv").classList.toggle("active", this.tvDirector.enabled);
    $("btn-tv").textContent = this.tvDirector.enabled ? `📺 ${t("tvModeActive")}` : `📺 ${t("tvMode")}`;
  }

  renderStats() {
    const list = this.vessels.renderList;
    const moving = list.filter((v) => (v.sog || 0) > 0.5).length;
    const moored = list.length - moving;

    $("stat-total").textContent = String(list.length);
    $("stat-underway").textContent = String(moving);
    $("stat-moored").textContent = String(moored);
    $("clock-kst").textContent = `${this.timeEngine.getKstTimeString()} KST`;
    $("spotted-count").textContent = String(this.vessels.spotted.size);

    if (this.weather && this.weather.tempC != null) {
      const wxPart = this.weather.wx ? ` · ${this.weather.wx}` : "";
      const windPart =
        this.weather.windKt != null ? ` · ${this.weather.windKt}${t("windUnit")}` : "";
      $("weather-pill").textContent = `${this.weather.tempC}°C${windPart}${wxPart}`;
    } else {
      $("weather-pill").textContent = "RKPK";
    }
  }

  renderEventLog() {
    const ul = $("port-log-list");
    if (!ul) return;
    if (this.eventFeed.events.length === 0) {
      ul.innerHTML = `<li class="log-empty">${t("portLogEmpty")}</li>`;
      return;
    }
    ul.innerHTML = "";
    for (const ev of this.eventFeed.events.slice(0, 12)) {
      const li = document.createElement("li");
      li.className = `log-item kind-${ev.kind}`;
      if (ev.vesselId) {
        li.classList.add("clickable");
        li.addEventListener("click", () => this.selectVessel(ev.vesselId, true));
      }
      const timeSpan = document.createElement("span");
      timeSpan.className = "log-time";
      timeSpan.textContent = ev.time;
      const textSpan = document.createElement("span");
      textSpan.className = "log-text";
      textSpan.textContent = this.eventFeed.formatEvent(ev);
      li.append(timeSpan, textSpan);
      ul.appendChild(li);
    }
  }

  renderVesselCard() {
    const card = $("vessel-card");
    if (!this.selectedId) {
      card.hidden = true;
      return;
    }
    const v = this.vessels.getById(this.selectedId);
    if (!v) {
      card.hidden = true;
      return;
    }
    card.hidden = false;

    const { length, beam } = getEffectiveDimensions(v);
    const hasExactSize = v.length > 0 && v.beam > 0;
    const zoneKey = classifyHarborZone(v.lon, v.lat);

    $("vc-name").textContent = v.name;
    $("vc-flag").textContent = v.flag || "—";
    $("vc-class").textContent = shipCategoryLabel(v.shipType);
    $("vc-zone").textContent = t(zoneKey);
    $("vc-size").textContent = hasExactSize
      ? `${v.length}${t("meters")} × ${v.beam}${t("meters")}`
      : `~${Math.round(length)}${t("meters")} × ${Math.round(beam)}${t("meters")}`;
    $("vc-speed").textContent = `${(v.sog || 0).toFixed(1)} ${t("knots")}`;
    $("vc-heading").textContent = `${Math.round(v.heading || 0)}°`;
    $("vc-dest").textContent = v.destination || t("unknown");
    $("vc-mmsi").textContent = String(v.mmsi || "—");
    $("vc-status").textContent = navStatusLabel(v.navStatus);
    $("vc-track").textContent =
      v.track && v.track.length >= 2 ? `${v.track.length} pts` : "—";

    const followBtn = $("vessel-follow");
    const isFollowing = this.followingId === v.id;
    followBtn.classList.toggle("active", isFollowing);
    followBtn.textContent = isFollowing ? t("followingVessel") : t("followVessel");
  }

  renderCollection() {
    const grid = $("collection-grid");
    const items = [...this.vessels.spotted.values()].sort(
      (a, b) => (b.length || 0) - (a.length || 0)
    );
    const filtered =
      this.collectionFilter === "all"
        ? items
        : items.filter((it) => shipCategoryKey(it.shipType) === this.collectionFilter);

    grid.innerHTML = "";
    if (filtered.length === 0) {
      grid.innerHTML = `<p class="empty-msg">${t("collectionEmpty")}</p>`;
      return;
    }

    for (const item of filtered) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "collection-item";
      btn.innerHTML = `
        <div class="ci-top">
          <span class="ci-name"></span>
          <span class="ci-flag"></span>
        </div>
        <div class="ci-meta"></div>
      `;
      btn.querySelector(".ci-name").textContent = item.name;
      btn.querySelector(".ci-flag").textContent = item.flag || "INTL";
      const sizeStr = item.length ? ` · ${item.length}m` : "";
      btn.querySelector(".ci-meta").textContent = `${shipCategoryLabel(item.shipType)}${sizeStr}`;
      btn.addEventListener("click", () => {
        this.closeModal("collection-modal");
        this.selectVessel(item.id, true);
      });
      grid.appendChild(btn);
    }
  }

  startLoop() {
    let lastTs = performance.now();
    const frame = (ts) => {
      const dtSec = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;
      const nowSec = ts / 1000;

      this.timeEngine.tick(dtSec);
      const list = this.vessels.update(dtSec, this.timeEngine);

      // TV Mode or manual vessel follow
      if (this.tvDirector.enabled) {
        const tvTarget = this.tvDirector.update(list, this.camera);
        if (tvTarget && tvTarget !== this.selectedId) {
          this.selectedId = tvTarget;
          this.renderVesselCard();
        }
      } else if (this.followingId) {
        const fv = this.vessels.getById(this.followingId);
        if (fv) this.camera.focusOn(fv.x, fv.y);
      }

      this.camera.update(dtSec);

      // Render pipeline
      const lighting = this.timeEngine.getLightingState();
      const palette = resolvePalette(lighting);
      document.body.classList.toggle("night-ui", lighting.night > 0.55);

      if (this.mapLayer) {
        this.mapLayer.drawSea(this.ctx, this.camera, palette, nowSec);
        this.mapLayer.drawBaseTerrain(this.ctx, this.camera, palette);
        this.vesselRenderer.draw(this.ctx, this.camera, list, palette, {
          selectedId: this.selectedId,
          hoveredId: this.hoveredId,
          nowSec,
        });
        this.mapLayer.drawOverhead(this.ctx, this.camera, palette, nowSec);
        this.atmosphere.draw(this.ctx, this.camera, palette, this.weather, nowSec);
      }

      // Throttled UI sync (~2Hz)
      if (ts - this.lastUiSync > 500) {
        this.lastUiSync = ts;
        const kstStr = this.timeEngine.getKstTimeString();
        this.eventFeed.observe(list, kstStr);
        this.renderStats();
        this.renderEventLog();
        if (this.selectedId) this.renderVesselCard();
        if (this.timeEngine.mode === "replay") {
          $("replay-scrubber").value = String(Math.round(this.timeEngine.replayProgress * 1000));
        }
      }

      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  const app = new LiveDioramaApp();
  app.init().catch((err) => {
    console.error("LiveDiorama init failed:", err);
  });
});
