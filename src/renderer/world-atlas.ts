import { pickLocale } from "../i18n";
import { resolveNonOverlappingLabels, type LabelCandidate } from "./vessel-sprites";
import type { ResolvedMapPalette } from "./palette";
import type {
  CatalogSceneId,
  DioramaDomain,
  GlobalSceneCatalogEntry,
  WorldAtlasData,
} from "../types/diorama";

interface PinHitTarget {
  id: CatalogSceneId;
  sx: number;
  sy: number;
  radius: number;
}

/**
 * Lightweight, zero-dependency Canvas 2D World Atlas Explorer.
 * Renders Natural Earth 110m landmasses in the Harbor Chart Instrument palette,
 * with interactive pan/zoom and Live / Blueprint multi-domain scene pins.
 */
export class WorldAtlasRenderer {
  private polygons: [number, number][][] = [];
  centerLon = 105; // East Asia / Global Pacific-Eurasia balanced start
  centerLat = 26;
  zoom = 2.6; // pixels per degree
  targetLon = 105;
  targetLat = 26;
  targetZoom = 2.6;
  viewportW = 1280;
  viewportH = 800;
  hitTargets: PinHitTarget[] = [];

  setData(data: WorldAtlasData): void {
    this.polygons = data.polygons ?? [];
  }

  setViewport(w: number, h: number): void {
    this.viewportW = Math.max(1, w);
    this.viewportH = Math.max(1, h);
  }

  resetView(): void {
    const baseZoom = Math.max(2.2, Math.min(5.2, this.viewportW / 320));
    this.centerLon = 102;
    this.centerLat = 25;
    this.zoom = baseZoom;
    this.targetLon = this.centerLon;
    this.targetLat = this.centerLat;
    this.targetZoom = baseZoom;
  }

  focusOn(lon: number, lat: number, zoom = 6.5): void {
    this.targetLon = Math.max(-180, Math.min(180, lon));
    this.targetLat = Math.max(-55, Math.min(72, lat));
    this.targetZoom = Math.max(1.8, Math.min(28, zoom));
  }

  panByScreen(dx: number, dy: number): void {
    this.targetLon -= dx / this.zoom;
    this.targetLat += dy / (this.zoom * 1.15);
    this.clampTargets();
    this.centerLon = this.targetLon;
    this.centerLat = this.targetLat;
  }

  zoomAtScreen(factor: number, sx: number, sy: number): void {
    const before = this.screenToLonLat(sx, sy);
    const nextZoom = Math.max(1.8, Math.min(28, this.targetZoom * factor));
    this.targetZoom = nextZoom;
    this.targetLon = before.lon - (sx - this.viewportW / 2) / nextZoom;
    this.targetLat = before.lat + (sy - this.viewportH / 2) / (nextZoom * 1.15);
    this.clampTargets();
  }

  private clampTargets(): void {
    this.targetLon = Math.max(-180, Math.min(180, this.targetLon));
    this.targetLat = Math.max(-55, Math.min(74, this.targetLat));
  }

  update(dtSec: number): void {
    const ease = 1 - Math.exp(-Math.min(dtSec, 0.1) * 7.5);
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

  draw(
    ctx: CanvasRenderingContext2D,
    palette: ResolvedMapPalette,
    scenes: readonly GlobalSceneCatalogEntry[],
    opts: {
      domainFilter: DioramaDomain | "all";
      selectedId: CatalogSceneId | null;
      hoveredId: CatalogSceneId | null;
      nowSec: number;
    }
  ): void {
    const w = this.viewportW;
    const h = this.viewportH;
    this.hitTargets = [];

    // 1. Ocean backdrop gradient
    const grad = ctx.createLinearGradient(0, 0, w * 0.35, h);
    grad.addColorStop(0, palette.seaMid);
    grad.addColorStop(1, palette.seaDeep);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 2. Cartographic 30-degree graticule
    ctx.save();
    ctx.strokeStyle =
      palette.night > 0.5 ? "rgba(140, 195, 240, 0.12)" : "rgba(255, 255, 255, 0.24)";
    ctx.lineWidth = 1;
    for (let lon = -180; lon <= 180; lon += 30) {
      const { sx } = this.lonLatToScreen(lon, 0);
      if (sx < -2 || sx > w + 2) continue;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.stroke();
    }
    for (let lat = -60; lat <= 75; lat += 30) {
      const { sy } = this.lonLatToScreen(0, lat);
      if (sy < -2 || sy > h + 2) continue;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Natural Earth 110m landmasses (with wrap copies at -360 / 0 / +360)
    const offsets = [-360, 0, 360];
    ctx.save();
    ctx.lineJoin = "round";
    for (const lonOff of offsets) {
      for (const ring of this.polygons) {
        if (ring.length < 3) continue;
        ctx.beginPath();
        for (let i = 0; i < ring.length; i++) {
          const { sx, sy } = this.lonLatToScreen(ring[i][0] + lonOff, ring[i][1]);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.strokeStyle = palette.seaShallow;
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.fillStyle = palette.land;
        ctx.fill();
        ctx.strokeStyle = palette.landStroke;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    ctx.restore();

    // 4. Scene pins (Live = pulsing solid pin, Blueprint = dashed ring pin)
    const filtered =
      opts.domainFilter === "all"
        ? scenes
        : scenes.filter((s) => s.domain === opts.domainFilter);

    const candidates: LabelCandidate[] = [];
    ctx.font = '600 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';

    for (const sc of filtered) {
      const { sx, sy } = this.lonLatToScreen(sc.coords.lon, sc.coords.lat);
      if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) continue;

      const isSelected = sc.id === opts.selectedId;
      const isHovered = sc.id === opts.hoveredId;
      const isLive = sc.status === "live";

      this.hitTargets.push({ id: sc.id, sx, sy, radius: 18 });

      ctx.save();
      ctx.translate(sx, sy);

      const accent = palette.night > 0.45 ? "#5CC8F0" : "#0B6E87";
      const liveGreen = palette.night > 0.45 ? "#4ADE9B" : "#0F7A4F";
      const railAmber = palette.night > 0.45 ? "#F5B94A" : "#9A5A06";
      const pinColor = isLive
        ? liveGreen
        : sc.domain === "rail"
          ? railAmber
          : accent;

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
        ctx.arc(0, 0, isSelected || isHovered ? 9 : 7, 0, Math.PI * 2);
        ctx.fillStyle = liveGreen;
        ctx.fill();
        ctx.strokeStyle = palette.night > 0.45 ? "#0E1826" : "#FBF8F1";
        ctx.lineWidth = 2;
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
        ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = pinColor;
        ctx.fill();
      }

      if (isSelected) {
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.restore();

      const label = pickLocale(sc.shortEn, sc.shortKo);
      const tw = ctx.measureText(label).width + 14;
      candidates.push({
        id: sc.id,
        text: label,
        px: sx,
        py: sy - 20,
        width: tw,
        height: 19,
        priority: isSelected ? 1000 : isHovered ? 900 : isLive ? 600 : 300,
        isSelected,
      });
    }

    const placed = resolveNonOverlappingLabels(candidates, 4);
    ctx.save();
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
  }

  pick(sx: number, sy: number): CatalogSceneId | null {
    let best: CatalogSceneId | null = null;
    let bestDist = Infinity;
    for (const t of this.hitTargets) {
      const d = Math.hypot(sx - t.sx, sy - t.sy);
      if (d <= t.radius && d < bestDist) {
        best = t.id;
        bestDist = d;
      }
    }
    return best;
  }
}
