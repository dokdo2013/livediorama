import { shipCategoryKey } from "../i18n/index.js";

const DEFAULT_SIZE = {
  cargo: { length: 135, beam: 22 },
  tanker: { length: 115, beam: 19 },
  passenger: { length: 145, beam: 24 },
  tug: { length: 34, beam: 11 },
  fishing: { length: 28, beam: 8 },
  pleasure: { length: 20, beam: 6 },
  other: { length: 48, beam: 12 },
};

const CONTAINER_PALETTE = [
  "#c94a38",
  "#2b6cb0",
  "#d69e2e",
  "#2f855a",
  "#4a5568",
  "#dd6b20",
  "#319795",
];

function hashInt(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getEffectiveDimensions(vessel) {
  const cat = shipCategoryKey(vessel.shipType);
  const def = DEFAULT_SIZE[cat] || DEFAULT_SIZE.other;
  const length = vessel.length && vessel.length >= 12 ? Math.min(400, vessel.length) : def.length;
  const beam = vessel.beam && vessel.beam >= 4 ? Math.min(68, vessel.beam) : Math.max(def.beam, length * 0.17);
  return { length, beam, cat };
}

/**
 * Draw wakes, selected vessel 6h track, top-down miniature ships scaled to real meters,
 * navigation lights at night, and clean selection/name badges.
 */
export class VesselRenderer {
  constructor(projection) {
    this.projection = projection;
    this.hitTargets = []; // updated every frame for crisp mouse picking
  }

  draw(ctx, camera, vessels, palette, { selectedId, hoveredId, nowSec }) {
    this.hitTargets = [];

    // 1. Selected vessel full 6h historical track (in world space)
    const selected = vessels.find((v) => v.id === selectedId);
    if (selected && Array.isArray(selected.track) && selected.track.length >= 2) {
      ctx.save();
      ctx.translate(camera.viewportW / 2, camera.viewportH / 2);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.translate(-camera.x, -camera.y);

      ctx.beginPath();
      selected.track.forEach(([lon, lat], i) => {
        const p = this.projection.lonLatToWorld(lon, lat);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.strokeStyle =
        palette.night > 0.45 ? "rgba(96, 205, 255, 0.72)" : "rgba(20, 110, 190, 0.65)";
      ctx.lineWidth = Math.max(2.2 / camera.zoom, 5);
      ctx.setLineDash([12 / camera.zoom, 8 / camera.zoom]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 2. Wake trails for underway ships
    ctx.save();
    ctx.translate(camera.viewportW / 2, camera.viewportH / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    for (const v of vessels) {
      if (!v.wake || v.wake.length < 2 || v.sog <= 0.4) continue;
      for (let i = 1; i < v.wake.length; i++) {
        const t = i / v.wake.length;
        ctx.strokeStyle =
          palette.night > 0.5
            ? `rgba(170, 220, 255, ${t * 0.28})`
            : `rgba(255, 255, 255, ${t * 0.58})`;
        ctx.lineWidth = Math.max(2.5 / camera.zoom, 6 * t);
        ctx.beginPath();
        ctx.moveTo(v.wake[i - 1][0], v.wake[i - 1][1]);
        ctx.lineTo(v.wake[i][0], v.wake[i][1]);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 3. Draw each ship in screen space with real meter scaling + minimum miniature legibility
    for (const v of vessels) {
      const { sx, sy } = camera.worldToScreen(v.x, v.y);
      const { length, beam, cat } = getEffectiveDimensions(v);
      const scaleLen = Math.max(15, length * camera.zoom);
      const scaleBeam = Math.max(6.2, Math.min(scaleLen * 0.44, beam * camera.zoom));
      const margin = Math.max(120, scaleLen * 0.8 + 40);
      if (
        sx < -margin ||
        sx > camera.viewportW + margin ||
        sy < -margin ||
        sy > camera.viewportH + margin
      ) {
        continue;
      }

      const isSelected = v.id === selectedId;
      const isHovered = v.id === hoveredId;

      this.hitTargets.push({
        id: v.id,
        sx,
        sy,
        radius: Math.max(14, scaleLen * 0.6),
      });

      ctx.save();
      ctx.translate(sx, sy);

      // Selection / hover halo ring
      if (isSelected || isHovered) {
        const pulse = isSelected ? 1 + Math.sin(nowSec * 4) * 0.08 : 1;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(18, scaleLen * 0.72) * pulse, 0, Math.PI * 2);
        ctx.strokeStyle = isSelected ? "#38bdf8" : "rgba(255,255,255,0.85)";
        ctx.lineWidth = isSelected ? 2.4 : 1.5;
        ctx.stroke();
      }

      // Rotate so 0° heading points North (-Y in canvas)
      ctx.rotate(((v.heading || 0) * Math.PI) / 180);

      // Soft water shadow beneath hull
      ctx.save();
      ctx.translate(2.5, 3.2);
      this.traceHull(ctx, scaleLen, scaleBeam);
      ctx.fillStyle = "rgba(8, 22, 34, 0.34)";
      ctx.fill();
      ctx.restore();

      // V-shaped bow wave foam when moving
      if (v.sog > 0.6) {
        ctx.strokeStyle =
          palette.night > 0.5 ? "rgba(180,230,255,0.45)" : "rgba(255,255,255,0.8)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-scaleBeam * 0.65, -scaleLen * 0.15);
        ctx.quadraticCurveTo(0, -scaleLen * 0.58, scaleBeam * 0.65, -scaleLen * 0.15);
        ctx.stroke();
      }

      this.drawVesselBody(ctx, scaleLen, scaleBeam, cat, v, palette);

      // Night maritime navigation lights (Red Port, Green Starboard, White Masthead)
      if (palette.night > 0.28) {
        const a = Math.min(1, palette.night * 1.1);
        const dot = (dx, dy, rgb) => {
          const g = ctx.createRadialGradient(dx, dy, 0.5, dx, dy, 7);
          g.addColorStop(0, `rgba(${rgb},${a})`);
          g.addColorStop(1, `rgba(${rgb},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(dx, dy, 7, 0, Math.PI * 2);
          ctx.fill();
        };
        dot(-scaleBeam * 0.45, -scaleLen * 0.1, "255,70,70"); // Port red
        dot(scaleBeam * 0.45, -scaleLen * 0.1, "60,235,120"); // Starboard green
        dot(0, -scaleLen * 0.38, "255,248,210"); // Masthead white
      }

      ctx.restore();

      // Vessel callout tag (shown for selected, hovered, moving ships, or when zoomed in)
      const showLabel =
        isSelected || isHovered || v.sog > 0.8 || (camera.zoom > 0.28 && length >= 70);
      if (showLabel) {
        ctx.save();
        ctx.font = `${isSelected ? "700" : "600"} 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        const speedTag = v.sog > 0.4 ? ` · ${v.sog.toFixed(1)}kt` : "";
        const text = `${v.name}${speedTag}`;
        const tw = ctx.measureText(text).width;
        const px = sx;
        const py = sy - Math.max(14, scaleLen * 0.55) - 10;

        ctx.fillStyle = isSelected
          ? "rgba(14, 116, 144, 0.94)"
          : palette.night > 0.5
            ? "rgba(15, 25, 38, 0.84)"
            : "rgba(255, 255, 255, 0.88)";
        ctx.beginPath();
        ctx.roundRect(px - tw / 2 - 5, py - 8.5, tw + 10, 17, 5);
        ctx.fill();

        ctx.fillStyle = isSelected
          ? "#ffffff"
          : palette.night > 0.5
            ? "#e2eef8"
            : "#1c2b3a";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, px, py);
        ctx.restore();
      }
    }
  }

  traceHull(ctx, len, beam) {
    const hl = len / 2;
    const hb = beam / 2;
    ctx.beginPath();
    ctx.moveTo(0, -hl); // sharp bow
    ctx.quadraticCurveTo(hb * 1.02, -hl * 0.55, hb, -hl * 0.15);
    ctx.lineTo(hb * 0.92, hl * 0.78);
    ctx.quadraticCurveTo(hb * 0.75, hl, 0, hl); // rounded stern
    ctx.quadraticCurveTo(-hb * 0.75, hl, -hb * 0.92, hl * 0.78);
    ctx.lineTo(-hb, -hl * 0.15);
    ctx.quadraticCurveTo(-hb * 1.02, -hl * 0.55, 0, -hl);
    ctx.closePath();
  }

  drawVesselBody(ctx, len, beam, cat, vessel, palette) {
    const seed = hashInt(String(vessel.mmsi || vessel.name || "ship"));
    const hl = len / 2;
    const hb = beam / 2;

    if (cat === "passenger") {
      // Crisp white ferry / cruise ship (e.g., SEONG HEE Busan-Shimonoseki ferry)
      this.traceHull(ctx, len, beam);
      ctx.fillStyle = "#f8fafc";
      ctx.fill();
      ctx.strokeStyle = "#1d4ed8";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Upper passenger deck & bridge windows
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(-hb * 0.65, -hl * 0.48, beam * 0.65, len * 0.68);
      ctx.fillStyle = palette.night > 0.35 ? "#fde68a" : "#2563eb";
      ctx.fillRect(-hb * 0.56, -hl * 0.52, beam * 0.56, Math.max(2.2, len * 0.08));
      // Funnel
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(-hb * 0.25, hl * 0.08, beam * 0.25, Math.max(3, len * 0.14));
      return;
    }

    if (cat === "cargo") {
      // Container / cargo vessel with colorful TEU container stacks!
      this.traceHull(ctx, len, beam);
      ctx.fillStyle = "#2b394a";
      ctx.fill();
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Colorful container rows along deck
      const rows = Math.max(2, Math.min(6, Math.floor(len / 9)));
      const boxW = beam * 0.36;
      const boxH = (len * 0.58) / rows;
      for (let r = 0; r < rows; r++) {
        const y = -hl * 0.52 + r * boxH;
        ctx.fillStyle = CONTAINER_PALETTE[(seed + r * 3) % CONTAINER_PALETTE.length];
        ctx.fillRect(-hb * 0.78, y, boxW, Math.max(2, boxH - 1.2));
        ctx.fillStyle = CONTAINER_PALETTE[(seed + r * 5 + 2) % CONTAINER_PALETTE.length];
        ctx.fillRect(hb * 0.06, y, boxW, Math.max(2, boxH - 1.2));
      }
      // Aft white superstructure bridge
      ctx.fillStyle = "#f1f5f9";
      ctx.fillRect(-hb * 0.72, hl * 0.26, beam * 0.72, Math.max(3.5, len * 0.17));
      return;
    }

    if (cat === "tanker") {
      // Terracotta / crimson tanker deck with central pipeline
      this.traceHull(ctx, len, beam);
      ctx.fillStyle = "#8c322c";
      ctx.fill();
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 0.9;
      ctx.stroke();

      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = Math.max(1, beam * 0.12);
      ctx.beginPath();
      ctx.moveTo(0, -hl * 0.6);
      ctx.lineTo(0, hl * 0.35);
      ctx.stroke();

      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(-hb * 0.7, hl * 0.32, beam * 0.7, Math.max(3.5, len * 0.18));
      return;
    }

    if (cat === "tug") {
      // Cute yellow/orange harbor tugboat
      this.traceHull(ctx, len, beam);
      ctx.fillStyle = "#f59e0b";
      ctx.fill();
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-hb * 0.5, -hl * 0.22, beam * 0.5, len * 0.35);
      return;
    }

    // Fishing / pleasure / workboat
    this.traceHull(ctx, len, beam);
    ctx.fillStyle = cat === "fishing" ? "#38bdf8" : "#cbd5e1";
    ctx.fill();
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-hb * 0.45, -hl * 0.12, beam * 0.45, len * 0.28);
  }

  pick(sx, sy) {
    let best = null;
    let bestDist = Infinity;
    for (const item of this.hitTargets) {
      const d = Math.hypot(sx - item.sx, sy - item.sy);
      if (d <= item.radius && d < bestDist) {
        best = item.id;
        bestDist = d;
      }
    }
    return best;
  }
}
