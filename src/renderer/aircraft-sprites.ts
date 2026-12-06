import type { DioramaCamera } from "../core/camera";
import type { RenderedAircraft } from "../core/aviation-entities";
import type { ResolvedMapPalette } from "./palette";
import type { ShadowCast } from "./diorama/sun";
import { resolveNonOverlappingLabels, type LabelCandidate } from "./vessel-sprites";

interface AircraftHitTarget {
  id: string;
  sx: number;
  sy: number;
  radius: number;
}

interface AirlineLivery {
  fuselage: string;
  tail: string;
  wings: string;
}

function getAirlineLivery(callsign: string, airline: string): AirlineLivery {
  const cs = callsign.toUpperCase();
  const al = airline.toLowerCase();
  if (cs.startsWith("KAL") || al.includes("korean")) {
    return { fuselage: "#5ABCE6", tail: "#0E4DA4", wings: "#DCE7F0" };
  }
  if (cs.startsWith("AAR") || al.includes("asiana")) {
    return { fuselage: "#F4F3EE", tail: "#C93232", wings: "#D9D6CE" };
  }
  if (cs.startsWith("JJA") || al.includes("jeju")) {
    return { fuselage: "#FFFFFF", tail: "#FF5A00", wings: "#E2E6EC" };
  }
  if (cs.startsWith("JNA") || al.includes("jin")) {
    return { fuselage: "#FFFFFF", tail: "#9CC924", wings: "#DCE3EB" };
  }
  if (cs.startsWith("TWB") || al.includes("t'way")) {
    return { fuselage: "#FFFFFF", tail: "#D9232E", wings: "#E2E6EC" };
  }
  if (cs.startsWith("UAE") || al.includes("emirates")) {
    return { fuselage: "#FFFFFF", tail: "#C89B3C", wings: "#E5E8EE" };
  }
  if (cs.startsWith("FDX") || cs.startsWith("UPS") || al.includes("cargo")) {
    return { fuselage: "#ECE7DD", tail: "#4D148C", wings: "#D3CFC7" };
  }
  return { fuselage: "#F7FAFD", tail: "#0B6E87", wings: "#D8E1EA" };
}

function isHeavyWidebody(aircraftType: string): boolean {
  const t = aircraftType.toUpperCase();
  return (
    t.startsWith("A38") ||
    t.startsWith("B74") ||
    t.startsWith("B77") ||
    t.startsWith("A35") ||
    t.startsWith("B78") ||
    t.startsWith("A33") ||
    t.startsWith("B76")
  );
}

/**
 * Tiny-SFO-inspired 2.5D Aircraft Renderer.
 * Lifts airborne aircraft by altitude (worldToScreen x, y, z) while projecting a
 * true sun-angle ground shadow at z = 0 so approaches and climbs feel palpably 3D.
 */
export class AircraftSpriteRenderer {
  private hitTargets: AircraftHitTarget[] = [];

  draw(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    aircraft: readonly RenderedAircraft[],
    palette: ResolvedMapPalette,
    cast: ShadowCast,
    opts: {
      selectedId: string | null;
      hoveredId: string | null;
      nowSec: number;
    }
  ): void {
    this.hitTargets = [];

    // Sort ground planes first, then higher altitude planes back-to-front
    const sorted = [...aircraft].sort((a, b) => {
      if (a.altitudeM !== b.altitudeM) return a.altitudeM - b.altitudeM;
      return camera.depthOf(a.x, a.y) - camera.depthOf(b.x, b.y);
    });

    const candidates: LabelCandidate[] = [];
    ctx.font = '600 10.5px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';

    for (const ac of sorted) {
      // Visually compressed diorama altitude so high approaches remain gracefully inside the frame
      const visualAltM = ac.onGround ? 3 : Math.min(340, 8 + ac.altitudeM * 0.24);
      const pos = camera.worldToScreen(ac.x, ac.y, visualAltM);
      if (
        pos.sx < -90 ||
        pos.sx > camera.viewportW + 90 ||
        pos.sy < -90 ||
        pos.sy > camera.viewportH + 90
      ) {
        continue;
      }

      const isSelected = ac.id === opts.selectedId;
      const isHovered = ac.id === opts.hoveredId;
      const heavy = isHeavyWidebody(ac.aircraftType);
      const baseScale = heavy ? 1.24 : 0.94;
      const zoomScale = Math.max(0.72, Math.min(2.1, camera.zoom * 5.2));
      const size = 12 * baseScale * zoomScale;
      const angRad = ((ac.heading - 90) * Math.PI) / 180 + camera.rotation;
      const livery = getAirlineLivery(ac.callsign, ac.airline);

      this.hitTargets.push({
        id: ac.id,
        sx: pos.sx,
        sy: pos.sy,
        radius: Math.max(16, size * 1.15),
      });

      // 1. Ground shadow cast at z = 0 offset by sun direction & altitude
      const shadowPos = camera.worldToScreen(
        ac.x + cast.dx * visualAltM,
        ac.y + cast.dy * visualAltM,
        0
      );
      const shadowAlpha = ac.onGround
        ? 0.34
        : Math.max(0.11, 0.32 - (visualAltM / 420) * 0.2) * cast.strength;
      ctx.save();
      ctx.translate(shadowPos.sx, shadowPos.sy);
      ctx.rotate(angRad);
      ctx.fillStyle = `rgba(10, 18, 28, ${shadowAlpha.toFixed(2)})`;
      this.traceAircraftSilhouette(ctx, size * (ac.onGround ? 0.96 : 0.88));
      ctx.fill();
      ctx.restore();

      // Subtle vertical altitude tether on selected airborne aircraft
      if (isSelected && !ac.onGround) {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = palette.night > 0.45 ? "rgba(92, 200, 240, 0.55)" : "rgba(11, 110, 135, 0.55)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pos.sx, pos.sy);
        ctx.lineTo(shadowPos.sx, shadowPos.sy);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Elevated 2.5D aircraft airframe
      ctx.save();
      ctx.translate(pos.sx, pos.sy);
      ctx.rotate(angRad);

      // Swept main wings + tailplane
      ctx.fillStyle = livery.wings;
      ctx.beginPath();
      // Main wings
      ctx.moveTo(size * 0.14, 0);
      ctx.lineTo(-size * 0.22, -size * 0.92);
      ctx.lineTo(-size * 0.38, -size * 0.88);
      ctx.lineTo(-size * 0.16, 0);
      ctx.lineTo(-size * 0.38, size * 0.88);
      ctx.lineTo(-size * 0.22, size * 0.92);
      ctx.closePath();
      ctx.fill();

      // Horizontal stabilizer
      ctx.beginPath();
      ctx.moveTo(-size * 0.52, 0);
      ctx.lineTo(-size * 0.78, -size * 0.36);
      ctx.lineTo(-size * 0.88, -size * 0.32);
      ctx.lineTo(-size * 0.72, 0);
      ctx.lineTo(-size * 0.88, size * 0.32);
      ctx.lineTo(-size * 0.78, size * 0.36);
      ctx.closePath();
      ctx.fill();

      // Fuselage body
      ctx.fillStyle = livery.fuselage;
      ctx.beginPath();
      ctx.ellipse(0, 0, size * 0.86, size * 0.165, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(22, 34, 48, 0.32)";
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Airline tail fin accent
      ctx.fillStyle = livery.tail;
      ctx.beginPath();
      ctx.roundRect(-size * 0.84, -size * 0.11, size * 0.30, size * 0.22, 1.5);
      ctx.fill();

      // Cockpit windshield
      ctx.fillStyle = "#1E2F42";
      ctx.beginPath();
      ctx.arc(size * 0.64, 0, size * 0.09, -Math.PI * 0.55, Math.PI * 0.55);
      ctx.fill();

      // Navigation wingtip lights (port red / starboard green) + landing light beam at night
      if (palette.night > 0.2 || !ac.onGround) {
        const strobe = Math.sin(opts.nowSec * 6.5 + ac.x * 0.01) > 0.85;
        ctx.fillStyle = "#FF4D4F";
        ctx.beginPath();
        ctx.arc(-size * 0.26, -size * 0.88, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#4ADE9B";
        ctx.beginPath();
        ctx.arc(-size * 0.26, size * 0.88, 1.5, 0, Math.PI * 2);
        ctx.fill();
        if (strobe) {
          ctx.fillStyle = "#FFFFFF";
          ctx.beginPath();
          ctx.arc(-size * 0.82, 0, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        if (palette.night > 0.25 && (ac.phase === "approach" || ac.phase === "climb" || ac.onGround)) {
          const beam = ctx.createLinearGradient(size * 0.8, 0, size * 2.6, 0);
          beam.addColorStop(0, `rgba(255, 248, 215, ${(0.55 * palette.night).toFixed(2)})`);
          beam.addColorStop(1, "rgba(255, 248, 215, 0)");
          ctx.fillStyle = beam;
          ctx.beginPath();
          ctx.moveTo(size * 0.8, -size * 0.08);
          ctx.lineTo(size * 2.6, -size * 0.45);
          ctx.lineTo(size * 2.6, size * 0.45);
          ctx.lineTo(size * 0.8, size * 0.08);
          ctx.closePath();
          ctx.fill();
        }
      }

      ctx.restore();

      // Selection ring
      if (isSelected || isHovered) {
        ctx.save();
        ctx.strokeStyle = palette.night > 0.45 ? "#5CC8F0" : "#0B6E87";
        ctx.lineWidth = isSelected ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.arc(pos.sx, pos.sy, Math.max(17, size * 1.1), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Label candidate
      const altTag = ac.onGround ? "TAXI" : `${ac.altitudeM}m`;
      const label = `${ac.callsign} · ${altTag}`;
      const tw = ctx.measureText(label).width + 12;
      candidates.push({
        id: ac.id,
        text: label,
        px: pos.sx,
        py: pos.sy - Math.max(18, size * 0.9),
        width: tw,
        height: 17,
        priority: isSelected ? 1000 : isHovered ? 900 : ac.source === "adsb" ? 650 : 420,
        isSelected,
      });
    }

    // Non-overlapping labels
    const placed = resolveNonOverlappingLabels(candidates, 4);
    ctx.save();
    ctx.font = '600 10.5px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const lbl of placed) {
      ctx.fillStyle = lbl.isSelected
        ? palette.night > 0.45
          ? "#5CC8F0"
          : "#0B6E87"
        : palette.night > 0.45
          ? "rgba(14, 24, 38, 0.90)"
          : "rgba(251, 248, 241, 0.92)";
      ctx.beginPath();
      ctx.roundRect(lbl.px - lbl.width / 2, lbl.py - lbl.height / 2, lbl.width, lbl.height, 4);
      ctx.fill();
      ctx.strokeStyle = lbl.isSelected
        ? "transparent"
        : palette.night > 0.45
          ? "rgba(52, 73, 106, 0.85)"
          : "rgba(201, 191, 174, 0.85)";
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

  private traceAircraftSilhouette(ctx: CanvasRenderingContext2D, size: number): void {
    ctx.beginPath();
    ctx.moveTo(size * 0.82, 0);
    ctx.lineTo(size * 0.14, -size * 0.12);
    ctx.lineTo(-size * 0.24, -size * 0.90);
    ctx.lineTo(-size * 0.38, -size * 0.86);
    ctx.lineTo(-size * 0.18, -size * 0.12);
    ctx.lineTo(-size * 0.54, -size * 0.10);
    ctx.lineTo(-size * 0.84, -size * 0.34);
    ctx.lineTo(-size * 0.88, 0);
    ctx.lineTo(-size * 0.84, size * 0.34);
    ctx.lineTo(-size * 0.54, size * 0.10);
    ctx.lineTo(-size * 0.18, size * 0.12);
    ctx.lineTo(-size * 0.38, size * 0.86);
    ctx.lineTo(-size * 0.24, size * 0.90);
    ctx.lineTo(size * 0.14, size * 0.12);
    ctx.closePath();
  }

  pick(sx: number, sy: number): string | null {
    let best: string | null = null;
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
