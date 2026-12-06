import type { WorldBounds } from "../types/diorama";

export interface CameraOptions {
  minZoom?: number;
  maxZoom?: number;
  initialX?: number;
  initialY?: number;
  initialZoom?: number;
}

export class DioramaCamera {
  worldBounds: WorldBounds;
  minZoom: number;
  maxZoom: number;
  x: number;
  y: number;
  zoom: number;
  targetX: number;
  targetY: number;
  targetZoom: number;
  viewportW: number;
  viewportH: number;

  constructor(worldBounds: WorldBounds, options: CameraOptions = {}) {
    this.worldBounds = worldBounds;
    this.minZoom = options.minZoom ?? 0.08;
    this.maxZoom = options.maxZoom ?? 2.6;
    this.x = options.initialX ?? 0;
    this.y = options.initialY ?? 0;
    this.zoom = options.initialZoom ?? 0.22;

    this.targetX = this.x;
    this.targetY = this.y;
    this.targetZoom = this.zoom;

    this.viewportW = 1280;
    this.viewportH = 800;
  }

  setWorldBounds(worldBounds: WorldBounds): void {
    this.worldBounds = worldBounds;
  }

  setViewport(w: number, h: number): void {
    this.viewportW = Math.max(1, w);
    this.viewportH = Math.max(1, h);
  }

  fitDefault(centerX = 0, centerY = 0, marginFactor = 0.88, zoomScale = 1.12): void {
    const zx = (this.viewportW * marginFactor) / this.worldBounds.width;
    const zy = (this.viewportH * marginFactor) / this.worldBounds.height;
    const z = Math.max(this.minZoom, Math.min(this.maxZoom, Math.max(zx, zy) * zoomScale));
    this.targetX = centerX;
    this.targetY = centerY;
    this.targetZoom = z;
    this.x = centerX;
    this.y = centerY;
    this.zoom = z;
  }

  worldToScreen(wx: number, wy: number): { sx: number; sy: number } {
    return {
      sx: (wx - this.x) * this.zoom + this.viewportW / 2,
      sy: (wy - this.y) * this.zoom + this.viewportH / 2,
    };
  }

  screenToWorld(sx: number, sy: number): { wx: number; wy: number } {
    return {
      wx: (sx - this.viewportW / 2) / this.zoom + this.x,
      wy: (sy - this.viewportH / 2) / this.zoom + this.y,
    };
  }

  panByScreen(dx: number, dy: number): void {
    this.targetX -= dx / this.zoom;
    this.targetY -= dy / this.zoom;
    this.clampTargets();
    this.x = this.targetX;
    this.y = this.targetY;
  }

  zoomAtScreen(factor: number, sx: number, sy: number): void {
    const before = this.screenToWorld(sx, sy);
    const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.targetZoom * factor));
    this.targetZoom = nextZoom;
    this.targetX = before.wx - (sx - this.viewportW / 2) / nextZoom;
    this.targetY = before.wy - (sy - this.viewportH / 2) / nextZoom;
    this.clampTargets();
  }

  focusOn(wx: number, wy: number, desiredZoom: number | null = null): void {
    this.targetX = wx;
    this.targetY = wy;
    if (desiredZoom !== null) {
      this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, desiredZoom));
    }
    this.clampTargets();
  }

  clampTargets(): void {
    const padX = this.worldBounds.width * 0.25;
    const padY = this.worldBounds.height * 0.25;
    this.targetX = Math.max(
      this.worldBounds.minX - padX,
      Math.min(this.worldBounds.maxX + padX, this.targetX)
    );
    this.targetY = Math.max(
      this.worldBounds.minY - padY,
      Math.min(this.worldBounds.maxY + padY, this.targetY)
    );
  }

  update(dtSec: number, instant = false): void {
    if (instant) {
      this.x = this.targetX;
      this.y = this.targetY;
      this.zoom = this.targetZoom;
      return;
    }
    const ease = 1 - Math.exp(-Math.min(dtSec, 0.1) * 7.5);
    this.x += (this.targetX - this.x) * ease;
    this.y += (this.targetY - this.y) * ease;
    this.zoom += (this.targetZoom - this.zoom) * ease;
  }
}
