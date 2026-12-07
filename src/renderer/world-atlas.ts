import { pickLocale } from "../i18n";
import { resolveNonOverlappingLabels, type LabelCandidate } from "./vessel-sprites";
import type { ResolvedMapPalette } from "./palette";
import type {
  CatalogSceneId,
  DioramaDomain,
  GlobalSceneCatalogEntry,
  WorldAtlasData,
} from "../types/diorama";

export type AtlasRegionId = "global" | "americas" | "europe" | "east-asia" | "korea";

export interface AtlasRegionPreset {
  id: AtlasRegionId;
  labelEn: string;
  labelKo: string;
  lon: number;
  lat: number;
  /** null means fit full Atlantic-centered world */
  zoom: number | null;
}

export const ATLAS_REGION_PRESETS: readonly AtlasRegionPreset[] = [
  { id: "global", labelEn: "Global", labelKo: "세계 전체", lon: -10, lat: 24, zoom: null },
  { id: "americas", labelEn: "Americas", labelKo: "미주", lon: -96, lat: 30, zoom: 5.8 },
  { id: "europe", labelEn: "Europe", labelKo: "유럽", lon: 6, lat: 50, zoom: 16 },
  { id: "east-asia", labelEn: "East Asia", labelKo: "동아시아", lon: 129, lat: 35, zoom: 11.5 },
  { id: "korea", labelEn: "Korea", labelKo: "한국", lon: 127.8, lat: 36.3, zoom: 44 },
];

export type WorldAtlasPickResult =
  | { kind: "scene"; id: CatalogSceneId }
  | {
      kind: "cluster";
      ids: CatalogSceneId[];
      lon: number;
      lat: number;
      suggestedZoom: number;
    };

interface PinHitTarget {
  kind: "scene";
  id: CatalogSceneId;
  sx: number;
  sy: number;
  radius: number;
}

interface ClusterHitTarget {
  kind: "cluster";
  ids: CatalogSceneId[];
  lon: number;
  lat: number;
  suggestedZoom: number;
  sx: number;
  sy: number;
  radius: number;
}

type AtlasHitTarget = PinHitTarget | ClusterHitTarget;

interface PinCluster {
  scenes: GlobalSceneCatalogEntry[];
  sx: number;
  sy: number;
  lon: number;
  lat: number;
}

const MIN_ZOOM = 1.9;
const MAX_ZOOM = 140;

/**
 * Atlantic-centered, zero-dependency Canvas 2D Global Diorama Atlas.
 * Renders Natural Earth 50m coastlines + 110m borders in the Cartographic Diorama Instrument
 * palette with deep zoom (up to 140 px/deg), smart clustering, hover hints,
 * and one-click diorama entry.
 */
export class WorldAtlasRenderer {
  private polygons: [number, number][][] = [];
  private borders: [number, number][][] = [];
  centerLon = -10; // Atlantic-centered global projection (Americas left, Europe/Africa center, Asia right)
  centerLat = 24;
  zoom = 3.2; // pixels per degree
  targetLon = -10;
  targetLat = 24;
  targetZoom = 3.2;
  viewportW = 1280;
  viewportH = 800;
  private velX = 0;
  private velY = 0;
  private hitTargets: AtlasHitTarget[] = [];

  setData(data: WorldAtlasData): void {
    this.polygons = data.polygons ?? [];
    this.borders = data.borders ?? [];
  }

  setViewport(w: number, h: number): void {
    this.viewportW = Math.max(1, w);
    this.viewportH = Math.max(1, h);
  }

  private effectiveMinZoom(): number {
    return Math.min(MIN_ZOOM, Math.max(0.95, this.viewportW / 380));
  }

  getGlobalFitZoom(): number {
    return Math.max(this.effectiveMinZoom(), Math.min(4.8, this.viewportW / 345));
  }

  resetView(): void {
    this.stopInertia();
    const baseZoom = this.getGlobalFitZoom();
    this.centerLon = -10;
    this.centerLat = 24;
    this.zoom = baseZoom;
    this.targetLon = this.centerLon;
    this.targetLat = this.centerLat;
    this.targetZoom = baseZoom;
  }

  focusRegion(regionId: AtlasRegionId): void {
    const preset = ATLAS_REGION_PRESETS.find((r) => r.id === regionId) ?? ATLAS_REGION_PRESETS[0];
    this.focusOn(preset.lon, preset.lat, preset.zoom ?? this.getGlobalFitZoom());
  }

  focusOn(lon: number, lat: number, zoom = 14): void {
    this.stopInertia();
    this.targetLon = Math.max(-180, Math.min(180, lon));
    this.targetLat = Math.max(-55, Math.min(72, lat));
    this.targetZoom = Math.max(this.effectiveMinZoom(), Math.min(MAX_ZOOM, zoom));
  }

  panByScreen(dx: number, dy: number): void {
    this.stopInertia();
    this.applyPanDelta(dx, dy);
  }

  private applyPanDelta(dx: number, dy: number): void {
    this.targetLon -= dx / this.zoom;
    this.targetLat += dy / (this.zoom * 1.15);
    this.clampTargets();
    this.centerLon = this.targetLon;
    this.centerLat = this.targetLat;
  }

  transformAtScreen(opts: {
    prevX: number;
    prevY: number;
    nextX: number;
    nextY: number;
    scaleFactor: number;
  }): void {
    this.stopInertia();
    const anchor = this.screenToLonLat(opts.prevX, opts.prevY);
    const nextZoom = Math.max(
      this.effectiveMinZoom(),
      Math.min(MAX_ZOOM, this.zoom * opts.scaleFactor)
    );
    this.zoom = nextZoom;
    this.targetZoom = nextZoom;
    this.targetLon = anchor.lon - (opts.nextX - this.viewportW / 2) / nextZoom;
    this.targetLat = anchor.lat + (opts.nextY - this.viewportH / 2) / (nextZoom * 1.15);
    this.clampTargets();
    this.centerLon = this.targetLon;
    this.centerLat = this.targetLat;
  }

  setPanVelocity(vxPxPerSec: number, vyPxPerSec: number): void {
    const speed = Math.hypot(vxPxPerSec, vyPxPerSec);
    if (!Number.isFinite(speed) || speed < 14) {
      this.velX = 0;
      this.velY = 0;
      return;
    }
    const scale = speed > 2200 ? 2200 / speed : 1;
    this.velX = vxPxPerSec * scale;
    this.velY = vyPxPerSec * scale;
  }

  stopInertia(): void {
    this.velX = 0;
    this.velY = 0;
  }

  zoomAtScreen(factor: number, sx: number, sy: number): void {
    this.stopInertia();
    // Anchor using target state so rapid wheel/pinch ticks never drift off the cursor.
    const beforeLon = this.targetLon + (sx - this.viewportW / 2) / this.targetZoom;
    const beforeLat = this.targetLat - (sy - this.viewportH / 2) / (this.targetZoom * 1.15);
    const nextZoom = Math.max(
      this.effectiveMinZoom(),
      Math.min(MAX_ZOOM, this.targetZoom * factor)
    );
    this.targetZoom = nextZoom;
    this.targetLon = beforeLon - (sx - this.viewportW / 2) / nextZoom;
    this.targetLat = beforeLat + (sy - this.viewportH / 2) / (nextZoom * 1.15);
    this.clampTargets();
  }

  private clampTargets(): void {
    // Allow slight horizontal wrap tolerance around Atlantic-centered world
    this.targetLon = Math.max(-185, Math.min(185, this.targetLon));
    this.targetLat = Math.max(-55, Math.min(74, this.targetLat));
  }

  update(dtSec: number): void {
    const step = Math.min(dtSec, 0.1);
    if (Math.hypot(this.velX, this.velY) >= 14) {
      this.applyPanDelta(this.velX * step, this.velY * step);
      const decay = Math.exp(-step * 6.8);
      this.velX *= decay;
      this.velY *= decay;
      if (Math.hypot(this.velX, this.velY) < 14) {
        this.velX = 0;
        this.velY = 0;
      }
    }
    const ease = 1 - Math.exp(-step * 10.2);
    this.centerLon += (this.targetLon - this.centerLon) * ease;
    this.centerLat += (this.targetLat - this.centerLat) * ease;
    this.zoom += (this.targetZoom - this.zoom) * ease;
  }

  lonLatToScreen(lon: number, lat: number): { sx: number; sy: number } {
    return {
      sx: this.viewportW / 2 + (lon - this.centerLon) * this.zoom,
      sy: this.viewportH / 2 - (lat - this.centerLat) * this.zoom * 1.15,
    };
  }

  screenToLonLat(sx: number, sy: number): { lon: number; lat: number } {
    return {
      lon: this.centerLon + (sx - this.viewportW / 2) / this.zoom,
      lat: this.centerLat - (sy - this.viewportH / 2) / (this.zoom * 1.15),
    };
  }

  private buildClusters(
    scenes: readonly GlobalSceneCatalogEntry[],
    thresholdPx = 28
  ): PinCluster[] {
    const clusters: PinCluster[] = [];
    // When zoomed in very closely, never cluster unless virtually identical coordinates
    const effThreshold = this.zoom >= 65 ? 10 : this.zoom >= 30 ? 18 : thresholdPx;

    // Sort live scenes first so cluster anchor biases toward live hubs
    const ordered = [...scenes].sort((a, b) =>
      a.status === b.status ? 0 : a.status === "live" ? -1 : 1
    );

    for (const sc of ordered) {
      const { sx, sy } = this.lonLatToScreen(sc.coords.lon, sc.coords.lat);
      let joined: PinCluster | null = null;
      for (const c of clusters) {
        if (Math.hypot(sx - c.sx, sy - c.sy) <= effThreshold) {
          joined = c;
          break;
        }
      }
      if (joined) {
        joined.scenes.push(sc);
        const n = joined.scenes.length;
        joined.lon = (joined.lon * (n - 1) + sc.coords.lon) / n;
        joined.lat = (joined.lat * (n - 1) + sc.coords.lat) / n;
        const nextPos = this.lonLatToScreen(joined.lon, joined.lat);
        joined.sx = nextPos.sx;
        joined.sy = nextPos.sy;
      } else {
        clusters.push({
          scenes: [sc],
          sx,
          sy,
          lon: sc.coords.lon,
          lat: sc.coords.lat,
        });
      }
    }
    return clusters;
  }

  private computeClusterZoom(scenes: readonly GlobalSceneCatalogEntry[]): number {
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const s of scenes) {
      if (s.coords.lon < minLon) minLon = s.coords.lon;
      if (s.coords.lon > maxLon) maxLon = s.coords.lon;
      if (s.coords.lat < minLat) minLat = s.coords.lat;
      if (s.coords.lat > maxLat) maxLat = s.coords.lat;
    }
    const spanLon = Math.max(0.15, maxLon - minLon);
    const spanLat = Math.max(0.15, maxLat - minLat);
    const fitLon = (this.viewportW * 0.34) / spanLon;
    const fitLat = (this.viewportH * 0.34) / (spanLat * 1.15);
    const ideal = Math.min(fitLon, fitLat);
    return Math.max(this.zoom * 2.5, Math.min(MAX_ZOOM * 0.85, Math.max(24, ideal)));
  }

  draw(
    ctx: CanvasRenderingContext2D,
    palette: ResolvedMapPalette,
    scenes: readonly GlobalSceneCatalogEntry[],
    opts: {
      domainFilter: DioramaDomain | "all";
      selectedId: CatalogSceneId | null;
      hovered: WorldAtlasPickResult | null;
      nowSec: number;
      enterHintText?: string;
      zoomHintText?: string;
      liveLabel?: string;
      blueprintLabel?: string;
    }
  ): void {
    const w = this.viewportW;
    const h = this.viewportH;
    this.hitTargets = [];

    // 1. Ocean backdrop gradient
    const grad = ctx.createLinearGradient(0, 0, w * 0.4, h);
    grad.addColorStop(0, palette.seaMid);
    grad.addColorStop(1, palette.seaDeep);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 2. Adaptive cartographic graticule (30deg -> 10deg -> 2deg as zoom deepens)
    const stepDeg = this.zoom >= 28 ? 2 : this.zoom >= 8 ? 10 : 30;
    ctx.save();
    ctx.strokeStyle =
      palette.night > 0.5 ? "rgba(140, 195, 240, 0.13)" : "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = 1;
    const topLeft = this.screenToLonLat(0, 0);
    const botRight = this.screenToLonLat(w, h);
    const minLon = Math.floor(topLeft.lon / stepDeg) * stepDeg;
    const maxLon = Math.ceil(botRight.lon / stepDeg) * stepDeg;
    const minLat = Math.max(-60, Math.floor(botRight.lat / stepDeg) * stepDeg);
    const maxLat = Math.min(78, Math.ceil(topLeft.lat / stepDeg) * stepDeg);

    for (let lon = minLon; lon <= maxLon; lon += stepDeg) {
      const { sx } = this.lonLatToScreen(lon, 0);
      if (sx < -2 || sx > w + 2) continue;
      ctx.globalAlpha = lon === 0 ? 0.55 : 1;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.stroke();
    }
    for (let lat = minLat; lat <= maxLat; lat += stepDeg) {
      const { sy } = this.lonLatToScreen(0, lat);
      if (sy < -2 || sy > h + 2) continue;
      ctx.globalAlpha = lat === 0 ? 0.6 : 1;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Natural Earth 50m landmasses (wrapped at -360 / 0 / +360)
    const offsets = [-360, 0, 360];
    const coastGlowW = Math.max(2, Math.min(6, 5.5 - this.zoom * 0.04));
    ctx.save();
    ctx.lineJoin = "round";
    for (const lonOff of offsets) {
      for (const ring of this.polygons) {
        if (ring.length < 3) continue;
        // Fast bounding-box cull
        let visible = false;
        for (let i = 0; i < ring.length; i += Math.max(1, Math.floor(ring.length / 8))) {
          const { sx, sy } = this.lonLatToScreen(ring[i][0] + lonOff, ring[i][1]);
          if (sx >= -120 && sx <= w + 120 && sy >= -120 && sy <= h + 120) {
            visible = true;
            break;
          }
        }
        if (!visible) continue;

        ctx.beginPath();
        for (let i = 0; i < ring.length; i++) {
          const { sx, sy } = this.lonLatToScreen(ring[i][0] + lonOff, ring[i][1]);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.strokeStyle = palette.seaShallow;
        ctx.lineWidth = coastGlowW;
        ctx.stroke();
        ctx.fillStyle = palette.land;
        ctx.fill();
        ctx.strokeStyle = palette.landStroke;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // 3b. Country border hairlines
    if (this.borders.length > 0) {
      ctx.strokeStyle =
        palette.night > 0.5 ? "rgba(74, 102, 134, 0.45)" : "rgba(155, 144, 126, 0.48)";
      ctx.lineWidth = 0.85;
      for (const lonOff of offsets) {
        for (const seg of this.borders) {
          if (seg.length < 2) continue;
          const p0 = this.lonLatToScreen(seg[0][0] + lonOff, seg[0][1]);
          const pN = this.lonLatToScreen(seg[seg.length - 1][0] + lonOff, seg[seg.length - 1][1]);
          if (
            Math.max(p0.sx, pN.sx) < -180 ||
            Math.min(p0.sx, pN.sx) > w + 180 ||
            Math.max(p0.sy, pN.sy) < -180 ||
            Math.min(p0.sy, pN.sy) > h + 180
          ) {
            continue;
          }
          ctx.beginPath();
          for (let i = 0; i < seg.length; i++) {
            const { sx, sy } = this.lonLatToScreen(seg[i][0] + lonOff, seg[i][1]);
            if (i === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          }
          ctx.stroke();
        }
      }
    }
    ctx.restore();

    // 4. Clustered & individual scene pins
    const filtered =
      opts.domainFilter === "all"
        ? scenes
        : scenes.filter((s) => s.domain === opts.domainFilter);
    const clusters = this.buildClusters(filtered);

    const accent = palette.night > 0.45 ? "#5CC8F0" : "#0B6E87";
    const liveGreen = palette.night > 0.45 ? "#4ADE9B" : "#0F7A4F";
    const railAmber = palette.night > 0.45 ? "#F5B94A" : "#9A5A06";
    const transitViolet = palette.night > 0.45 ? "#C09CFF" : "#6B46B2";

    const domainPinColor = (d: DioramaDomain): string => {
      if (d === "rail") return railAmber;
      if (d === "transit") return transitViolet;
      return accent;
    };

    const candidates: LabelCandidate[] = [];
    ctx.font = '600 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';

    let hoveredTooltip:
      | { sx: number; sy: number; title: string; subtitle: string; isLive: boolean; hint: string }
      | null = null;

    for (const cluster of clusters) {
      if (
        cluster.sx < -48 ||
        cluster.sx > w + 48 ||
        cluster.sy < -48 ||
        cluster.sy > h + 48
      ) {
        continue;
      }

      if (cluster.scenes.length > 1) {
        const liveCount = cluster.scenes.filter((s) => s.status === "live").length;
        const hasLive = liveCount > 0;
        const ids = cluster.scenes.map((s) => s.id);
        const suggestedZoom = this.computeClusterZoom(cluster.scenes);
        const isHovered =
          opts.hovered?.kind === "cluster" && opts.hovered.ids[0] === ids[0];

        this.hitTargets.push({
          kind: "cluster",
          ids,
          lon: cluster.lon,
          lat: cluster.lat,
          suggestedZoom,
          sx: cluster.sx,
          sy: cluster.sy,
          radius: 22,
        });

        ctx.save();
        ctx.translate(cluster.sx, cluster.sy);
        const baseColor = hasLive ? liveGreen : accent;

        if (hasLive) {
          const pulse = 1 + (Math.sin(opts.nowSec * 3.0) * 0.5 + 0.5) * 0.7;
          ctx.beginPath();
          ctx.arc(0, 0, 15 * pulse, 0, Math.PI * 2);
          ctx.strokeStyle = liveGreen;
          ctx.globalAlpha = 0.36;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        const r = isHovered ? 15 : 13;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = baseColor;
        ctx.fill();
        ctx.strokeStyle = palette.night > 0.45 ? "#0E1826" : "#FBF8F1";
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle = palette.night > 0.45 ? "#06202C" : "#FFFFFF";
        ctx.font = '700 11px "IBM Plex Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(cluster.scenes.length), 0, 0.5);
        ctx.restore();

        const countries = [...new Set(cluster.scenes.map((s) => s.countryCode))];
        const regionTag =
          countries.length === 1 && countries[0] === "KR"
            ? pickLocale(`Korea (${cluster.scenes.length})`, `한국 (${cluster.scenes.length})`)
            : countries.length === 1 && countries[0] === "JP"
              ? pickLocale(`Tokyo (${cluster.scenes.length})`, `도쿄 (${cluster.scenes.length})`)
              : `${countries.join("/")} · ${cluster.scenes.length}`;

        ctx.font = '600 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
        const tw = ctx.measureText(regionTag).width + 16;
        candidates.push({
          id: `cluster-${ids[0]}`,
          text: regionTag,
          px: cluster.sx,
          py: cluster.sy - 24,
          width: tw,
          height: 20,
          priority: hasLive ? 950 : 720,
          isSelected: isHovered,
        });

        if (isHovered) {
          hoveredTooltip = {
            sx: cluster.sx,
            sy: cluster.sy,
            title: regionTag,
            subtitle:
              liveCount > 0
                ? pickLocale(
                    `${liveCount} live · ${cluster.scenes.length} total dioramas`,
                    `라이브 ${liveCount}곳 · 전체 ${cluster.scenes.length}곳`
                  )
                : pickLocale(
                    `${cluster.scenes.length} blueprint dioramas`,
                    `설계도 ${cluster.scenes.length}곳`
                  ),
            isLive: hasLive,
            hint: opts.zoomHintText ?? pickLocale("Click to zoom in", "클릭하여 확대"),
          };
        }
        continue;
      }

      // Single scene pin
      const sc = cluster.scenes[0];
      const { sx, sy } = cluster;
      const isSelected = sc.id === opts.selectedId;
      const isHovered = opts.hovered?.kind === "scene" && opts.hovered.id === sc.id;
      const isLive = sc.status === "live";

      this.hitTargets.push({ kind: "scene", id: sc.id, sx, sy, radius: 19 });

      ctx.save();
      ctx.translate(sx, sy);

      const pinColor = isLive ? liveGreen : domainPinColor(sc.domain);

      if (isLive) {
        const pulse = 1 + (Math.sin(opts.nowSec * 3.2) * 0.5 + 0.5) * 0.9;
        ctx.beginPath();
        ctx.arc(0, 0, 10 * pulse, 0, Math.PI * 2);
        ctx.strokeStyle = liveGreen;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.beginPath();
        ctx.arc(0, 0, isSelected || isHovered ? 9.5 : 7.5, 0, Math.PI * 2);
        ctx.fillStyle = liveGreen;
        ctx.fill();
        ctx.strokeStyle = palette.night > 0.45 ? "#0E1826" : "#FBF8F1";
        ctx.lineWidth = 2.2;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, isSelected || isHovered ? 10 : 8, 0, Math.PI * 2);
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = pinColor;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = pinColor;
        ctx.fill();
      }

      if (isSelected || isHovered) {
        ctx.beginPath();
        ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
        ctx.strokeStyle = isLive ? liveGreen : accent;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.restore();

      const label = pickLocale(sc.shortEn, sc.shortKo);
      ctx.font = '600 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
      const tw = ctx.measureText(label).width + 14;
      candidates.push({
        id: sc.id,
        text: label,
        px: sx,
        py: sy - 20,
        width: tw,
        height: 19,
        priority: isHovered ? 1100 : isSelected ? 1000 : isLive ? 680 : 320,
        isSelected: isSelected || isHovered,
      });

      if (isHovered) {
        hoveredTooltip = {
          sx,
          sy,
          title: pickLocale(sc.nameEn, sc.nameKo),
          subtitle: `${sc.countryCode} · ${sc.code} · ${
            isLive
              ? (opts.liveLabel ?? "LIVE")
              : (opts.blueprintLabel ?? "BLUEPRINT")
          }`,
          isLive,
          hint: isLive
            ? (opts.enterHintText ?? pickLocale("Click to open diorama", "클릭하여 바로 입장"))
            : pickLocale("Click to inspect blueprint", "클릭하여 설계도 보기"),
        };
      }
    }

    // 5. Non-overlapping map labels
    const placed = resolveNonOverlappingLabels(candidates, 4);
    ctx.save();
    ctx.font = '600 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const lbl of placed) {
      ctx.fillStyle = lbl.isSelected
        ? palette.night > 0.45
          ? "#5CC8F0"
          : "#0B6E87"
        : palette.night > 0.45
          ? "rgba(14, 24, 38, 0.92)"
          : "rgba(251, 248, 241, 0.94)";
      ctx.beginPath();
      ctx.roundRect(lbl.px - lbl.width / 2, lbl.py - lbl.height / 2, lbl.width, lbl.height, 4);
      ctx.fill();

      ctx.strokeStyle = lbl.isSelected
        ? "transparent"
        : palette.night > 0.45
          ? "rgba(52, 73, 106, 0.9)"
          : "rgba(201, 191, 174, 0.9)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = lbl.isSelected
        ? palette.night > 0.45
          ? "#06202C"
          : "#FFFFFF"
        : palette.night > 0.45
          ? "#E6EFF8"
          : "#1B2633";
      ctx.fillText(lbl.text, lbl.px, lbl.py + 0.5);
    }
    ctx.restore();

    // 6. Floating hover callout card for crisp immediate affordance
    if (hoveredTooltip) {
      this.drawHoverTooltip(ctx, palette, hoveredTooltip);
    }
  }

  private drawHoverTooltip(
    ctx: CanvasRenderingContext2D,
    palette: ResolvedMapPalette,
    tip: { sx: number; sy: number; title: string; subtitle: string; isLive: boolean; hint: string }
  ): void {
    ctx.save();
    const padX = 11;
    const padY = 8;
    ctx.font = '600 12px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    const w1 = ctx.measureText(tip.title).width;
    ctx.font = '500 10.5px "IBM Plex Mono", monospace';
    const w2 = ctx.measureText(tip.subtitle).width;
    ctx.font = '600 10.5px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    const w3 = ctx.measureText(tip.hint).width;

    const boxW = Math.max(w1, w2, w3) + padX * 2;
    const boxH = 58;
    let bx = tip.sx - boxW / 2;
    let by = tip.sy + 20;
    if (by + boxH > this.viewportH - 14) {
      by = tip.sy - boxH - 28;
    }
    bx = Math.max(12, Math.min(this.viewportW - boxW - 12, bx));

    ctx.fillStyle = palette.night > 0.45 ? "rgba(14, 24, 38, 0.96)" : "rgba(251, 248, 241, 0.98)";
    ctx.strokeStyle = tip.isLive
      ? palette.night > 0.45
        ? "#4ADE9B"
        : "#0F7A4F"
      : palette.night > 0.45
        ? "#5CC8F0"
        : "#0B6E87";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = '600 12px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    ctx.fillStyle = palette.night > 0.45 ? "#E6EFF8" : "#1B2633";
    ctx.fillText(tip.title, bx + padX, by + padY);

    ctx.font = '500 10.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = palette.night > 0.45 ? "#A9BDD1" : "#4A5866";
    ctx.fillText(tip.subtitle, bx + padX, by + padY + 17);

    ctx.font = '600 10.5px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    ctx.fillStyle = tip.isLive
      ? palette.night > 0.45
        ? "#4ADE9B"
        : "#0F7A4F"
      : palette.night > 0.45
        ? "#5CC8F0"
        : "#0B6E87";
    ctx.fillText(tip.hint, bx + padX, by + padY + 34);
    ctx.restore();
  }

  pick(sx: number, sy: number, touchRadiusBonus = 0): WorldAtlasPickResult | null {
    let best: AtlasHitTarget | null = null;
    let bestDist = Infinity;
    for (const t of this.hitTargets) {
      const d = Math.hypot(sx - t.sx, sy - t.sy);
      if (d <= t.radius + touchRadiusBonus && d < bestDist) {
        best = t;
        bestDist = d;
      }
    }
    if (!best) return null;
    if (best.kind === "scene") {
      return { kind: "scene", id: best.id };
    }
    return {
      kind: "cluster",
      ids: best.ids,
      lon: best.lon,
      lat: best.lat,
      suggestedZoom: best.suggestedZoom,
    };
  }
}
