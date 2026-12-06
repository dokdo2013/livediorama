/**
 * Smooth 2D miniature diorama camera with pan, cursor-centered zoom,
 * bounds clamping, and gentle follow transitions (used by TV Mode & ship focus).
 */
export class DioramaCamera {
  constructor(worldBounds, options = {}) {
    this.worldBounds = worldBounds;
    this.minZoom = options.minZoom ?? 0.08; // pixels per meter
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

  setViewport(w, h) {
    this.viewportW = Math.max(1, w);
    this.viewportH = Math.max(1, h);
  }

  fitDefault(centerX = 0, centerY = 0, marginFactor = 0.88) {
    const zx = (this.viewportW * marginFactor) / this.worldBounds.width;
    const zy = (this.viewportH * marginFactor) / this.worldBounds.height;
    const z = Math.max(this.minZoom, Math.min(this.maxZoom, Math.max(zx, zy) * 1.18));
    this.targetX = centerX;
    this.targetY = centerY;
    this.targetZoom = z;
    this.x = centerX;
    this.y = centerY;
    this.zoom = z;
  }

  worldToScreen(wx, wy) {
    return {
      sx: (wx - this.x) * this.zoom + this.viewportW / 2,
      sy: (wy - this.y) * this.zoom + this.viewportH / 2,
    };
  }

  screenToWorld(sx, sy) {
    return {
      wx: (sx - this.viewportW / 2) / this.zoom + this.x,
      wy: (sy - this.viewportH / 2) / this.zoom + this.y,
    };
  }

  panByScreen(dx, dy) {
    this.targetX -= dx / this.zoom;
    this.targetY -= dy / this.zoom;
    this.clampTargets();
    // Instant feel while dragging
    this.x = this.targetX;
    this.y = this.targetY;
  }

  zoomAtScreen(factor, sx, sy) {
    const before = this.screenToWorld(sx, sy);
    const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.targetZoom * factor));
    this.targetZoom = nextZoom;
    this.targetX = before.wx - (sx - this.viewportW / 2) / nextZoom;
    this.targetY = before.wy - (sy - this.viewportH / 2) / nextZoom;
    this.clampTargets();
  }

  focusOn(wx, wy, desiredZoom = null) {
    this.targetX = wx;
    this.targetY = wy;
    if (desiredZoom !== null) {
      this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, desiredZoom));
    }
    this.clampTargets();
  }

  clampTargets() {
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

  update(dtSec) {
    const ease = 1 - Math.exp(-Math.min(dtSec, 0.1) * 7.5);
    this.x += (this.targetX - this.x) * ease;
    this.y += (this.targetY - this.y) * ease;
    this.zoom += (this.targetZoom - this.zoom) * ease;
  }
}
