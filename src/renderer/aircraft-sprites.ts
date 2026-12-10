import { AIRLINE_LIVERIES, identifyAirline, drawTailPattern } from "./diorama/airline-liveries";
import type { DioramaCamera } from "../core/camera";
import { quantisePpm, sharedModelSprites } from "./models/sprites";
import { drawBeam, drawLampAt, lampLevel } from "./diorama/lights";
import { flashOn } from "./diorama/ambient";
import { SCENE_LIGHTS, SCENE_LIGHT_RULES } from "../design-system/scene-tokens";
import type { RenderedAircraft } from "../core/aviation-entities";
import type { ResolvedMapPalette } from "./palette";
import type { ShadowCast } from "./diorama/sun";
import { resolveNonOverlappingLabels, type LabelCandidate } from "./vessel-sprites";
import { dodgeLabelFromRects, type LabelObstacle } from "./corridor-sprites";

interface AircraftHitTarget {
  id: string;
  sx: number;
  sy: number;
  radius: number;
}

export interface AirlineLivery {
  pattern?: number;
  fuselage: string;
  belly: string;
  tail: string;
  tailAccent: string;
  wings: string;
  engine: string;
}

export function getAirlineLivery(callsign: string, airline: string): AirlineLivery {
  const known = identifyAirline(callsign, airline);
  if (known) return AIRLINE_LIVERIES[known];
  const cs = callsign.toUpperCase();
  const al = airline.toLowerCase();
  if (cs.startsWith("KAL") || al.includes("korean")) {
    return {
      fuselage: "#64C3EC",
      belly: "#E8EFF5",
      tail: "#0E4DA4",
      tailAccent: "#D9383A",
      wings: "#DCE7F0",
      engine: "#4AA9D6",
    };
  }
  if (cs.startsWith("AAR") || al.includes("asiana")) {
    return {
      fuselage: "#F5F3EE",
      belly: "#C8C2B8",
      tail: "#2F3542",
      tailAccent: "#E03A3E",
      wings: "#D9D6CE",
      engine: "#E6E2D8",
    };
  }
  if (cs.startsWith("JJA") || al.includes("jeju")) {
    return {
      fuselage: "#FFFFFF",
      belly: "#DCE1E7",
      tail: "#FF5A00",
      tailAccent: "#FF9F1C",
      wings: "#E2E6EC",
      engine: "#FF5A00",
    };
  }
  if (cs.startsWith("JNA") || al.includes("jin")) {
    return {
      fuselage: "#FFFFFF",
      belly: "#D8E0E8",
      tail: "#A6D628",
      tailAccent: "#1B365D",
      wings: "#DCE3EB",
      engine: "#A6D628",
    };
  }
  if (cs.startsWith("TWB") || al.includes("t'way")) {
    return {
      fuselage: "#FFFFFF",
      belly: "#DCE1E7",
      tail: "#D9232E",
      tailAccent: "#F4F6F9",
      wings: "#E2E6EC",
      engine: "#D9232E",
    };
  }
  if (cs.startsWith("UAE") || al.includes("emirates")) {
    return {
      fuselage: "#FFFFFF",
      belly: "#D9D5CC",
      tail: "#C89B3C",
      tailAccent: "#D9232E",
      wings: "#E5E8EE",
      engine: "#F2EFE9",
    };
  }
  if (cs.startsWith("SIA") || al.includes("singapore")) {
    return {
      fuselage: "#FFFFFF",
      belly: "#D7DFEA",
      tail: "#0E2D6B",
      tailAccent: "#F0A81E",
      wings: "#DEE5EE",
      engine: "#0E2D6B",
    };
  }
  if (cs.startsWith("UAL") || cs.startsWith("SKW") || al.includes("united")) {
    return {
      fuselage: "#F7FAFD",
      belly: "#C7D2DE",
      tail: "#005DAA",
      tailAccent: "#56A0D3",
      wings: "#DCE3EC",
      engine: "#005DAA",
    };
  }
  if (cs.startsWith("DAL") || cs.startsWith("EDV") || al.includes("delta")) {
    return {
      fuselage: "#F7FAFD",
      belly: "#D0D9E3",
      tail: "#003366",
      tailAccent: "#E01933",
      wings: "#DCE3EC",
      engine: "#003366",
    };
  }
  if (cs.startsWith("AAL") || al.includes("american")) {
    return {
      fuselage: "#E9EDF2",
      belly: "#C5CDD7",
      tail: "#C8102E",
      tailAccent: "#0078D2",
      wings: "#D6DDE6",
      engine: "#DDE3EA",
    };
  }
  if (cs.startsWith("ASA") || al.includes("alaska")) {
    return {
      fuselage: "#FFFFFF",
      belly: "#D5DFEA",
      tail: "#01426A",
      tailAccent: "#41B6E6",
      wings: "#DCE3EB",
      engine: "#01426A",
    };
  }
  if (cs.startsWith("SWA") || al.includes("southwest")) {
    return {
      fuselage: "#304CB2",
      belly: "#21388A",
      tail: "#E51D23",
      tailAccent: "#FFBF27",
      wings: "#D6DDE6",
      engine: "#304CB2",
    };
  }
  if (cs.startsWith("JBU") || al.includes("jetblue")) {
    return {
      fuselage: "#FFFFFF",
      belly: "#D7E0EB",
      tail: "#003876",
      tailAccent: "#00A1DE",
      wings: "#DCE3EB",
      engine: "#003876",
    };
  }
  if (cs.startsWith("BAW") || al.includes("british")) {
    return {
      fuselage: "#F7FAFD",
      belly: "#CBD4DF",
      tail: "#075AAA",
      tailAccent: "#EF3340",
      wings: "#DCE3EC",
      engine: "#075AAA",
    };
  }
  if (cs.startsWith("AFR") || al.includes("air france")) {
    return {
      fuselage: "#FFFFFF",
      belly: "#D8E0E8",
      tail: "#002157",
      tailAccent: "#ED2939",
      wings: "#DCE3EC",
      engine: "#FFFFFF",
    };
  }
  if (cs.startsWith("DLH") || cs.startsWith("DLA") || al.includes("lufthansa")) {
    return {
      fuselage: "#F7FAFD",
      belly: "#D2DAE3",
      tail: "#05164D",
      tailAccent: "#F9BA00",
      wings: "#DCE3EC",
      engine: "#05164D",
    };
  }
  if (cs.startsWith("ANA") || (al.includes("all nippon") || al === "ana")) {
    return {
      fuselage: "#FFFFFF",
      belly: "#D5DFE9",
      tail: "#13448F",
      tailAccent: "#2A9FD6",
      wings: "#DCE3EC",
      engine: "#13448F",
    };
  }
  if (cs.startsWith("JAL") || al.includes("japan")) {
    return {
      fuselage: "#FFFFFF",
      belly: "#DCDFE4",
      tail: "#CC0000",
      tailAccent: "#FFFFFF",
      wings: "#DCE3EB",
      engine: "#FFFFFF",
    };
  }
  if (cs.startsWith("QTR") || al.includes("qatar")) {
    return {
      fuselage: "#ECEAE6",
      belly: "#CBC6BE",
      tail: "#5C0632",
      tailAccent: "#FFFFFF",
      wings: "#DCE2E8",
      engine: "#5C0632",
    };
  }
  if (cs.startsWith("FDX") || al.includes("fedex")) {
    return {
      fuselage: "#F3F5F8",
      belly: "#CDD4DC",
      tail: "#4D148C",
      tailAccent: "#FF6600",
      wings: "#D3CFC7",
      engine: "#4D148C",
    };
  }
  if (cs.startsWith("UPS")) {
    return {
      fuselage: "#F3EFE8",
      belly: "#C9BFB0",
      tail: "#351C15",
      tailAccent: "#FFB500",
      wings: "#D6CFC5",
      engine: "#351C15",
    };
  }
  if (cs.startsWith("CLX") || cs.startsWith("ICV") || al.includes("cargolux")) {
    return {
      fuselage: "#F5F7FA",
      belly: "#CFD6DF",
      tail: "#E31E24",
      tailAccent: "#003B73",
      wings: "#D8E0E8",
      engine: "#E31E24",
    };
  }
  if (cs.startsWith("DHK") || cs.startsWith("BCS") || cs.startsWith("BOX") || al.includes("dhl")) {
    return {
      fuselage: "#FFCC00",
      belly: "#D4A800",
      tail: "#D40511",
      tailAccent: "#FFCC00",
      wings: "#E2CE78",
      engine: "#D40511",
    };
  }
  if (cs.startsWith("GTI") || cs.startsWith("PAC") || cs.startsWith("AIH") || cs.startsWith("HYT") || al.includes("cargo")) {
    return {
      fuselage: "#ECE7DD",
      belly: "#C8C2B7",
      tail: "#002D72",
      tailAccent: "#D4AF37",
      wings: "#D3CFC7",
      engine: "#002D72",
    };
  }
  return {
    fuselage: "#F7FAFD",
    belly: "#D0DAE4",
    tail: "#0B6E87",
    tailAccent: "#5CC8F0",
    wings: "#D8E1EA",
    engine: "#C8D3DF",
  };
}

const AIRCRAFT_MODELS: Array<[RegExp, string]> = [
  [/^A38/, "aircraft-a388"],
  [/^B74/, "aircraft-b748"],
  [/^B77/, "aircraft-b77w"],
  [/^A35/, "aircraft-a359"],
  [/^B78/, "aircraft-b789"],
  [/^(A33|A34|A30|A31[0-9]?$|B76|MD11|IL96)/, "aircraft-a333"],
  [/^(A321|A21N|B75)/, "aircraft-a321"],
  [/^(B73|B3[789]M)/, "aircraft-b738"],
];

/** 3D model for an ICAO type designator (unknown types fall back to an A320-size narrowbody). */
export function aircraftModel(aircraftType: string): string {
  const t = aircraftType.toUpperCase();
  for (const [re, name] of AIRCRAFT_MODELS) if (re.test(t)) return name;
  return "aircraft-a320";
}

function isQuadEngine(aircraftType: string): boolean {
  const t = aircraftType.toUpperCase();
  return t.startsWith("A38") || t.startsWith("B74") || t.startsWith("A34");
}

function isHeavyWidebody(aircraftType: string): boolean {
  const t = aircraftType.toUpperCase();
  return (
    isQuadEngine(t) ||
    t.startsWith("B77") ||
    t.startsWith("A35") ||
    t.startsWith("B78") ||
    t.startsWith("A33") ||
    t.startsWith("B76")
  );
}

/**
 * High-Craft Tiny-SFO-inspired 2.5D Aircraft Renderer.
 * - Lifts airborne aircraft by altitude (worldToScreen x, y, z) with sun-angle ground shadows
 * - Renders twin-engine vs 4-engine nacelles, winglets, 3D shaded fuselage, and raised tail fin
 * - Draws subtle airborne approach/departure trails, touchdown smoke puffs, dual landing beams,
 *   red anti-collision beacon, and port/starboard wingtip navigation strobes.
 */
/** Most a flight tag may slide to clear a place name or panel before it is dropped (px). */
export const TAG_MAX_SHIFT_PX = 48;

/**
 * Flight tags must not sit on a runway, terminal or tower name, or under a HUD panel: the reviews
 * read "Runway A (16R / 34L)" over "JAL110" as "34L)110". Each tag takes the smallest nudge that
 * clears every blocker and every tag already kept, within TAG_MAX_SHIFT_PX of its aircraft;
 * otherwise it is dropped. Selected and hovered tags stay where they are.
 */
export function keepTagsClear<T extends { px: number; py: number; width: number; height: number; isSelected: boolean; priority: number }>(
  tags: readonly T[],
  blockers: readonly LabelObstacle[],
  viewportW: number,
  viewportH: number
): T[] {
  if (blockers.length === 0) return [...tags];
  const kept: T[] = [];
  const box = (t: T): LabelObstacle => ({ left: t.px - t.width / 2, top: t.py - t.height / 2, right: t.px + t.width / 2, bottom: t.py + t.height / 2 });
  for (const t of [...tags].sort((a, b) => b.priority - a.priority)) {
    if (t.isSelected || t.priority >= 900) {
      kept.push(t);
      continue;
    }
    const moved = dodgeLabelFromRects(t, [...blockers, ...kept.map(box)], viewportW, viewportH, 2);
    if (!moved || Math.hypot(moved.px - t.px, moved.py - t.py) > TAG_MAX_SHIFT_PX) continue;
    kept.push(moved);
  }
  return kept;
}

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
      /** Screen boxes (CSS px) of runway, terminal and tower names: a flight tag keeps off them. */
      avoid?: readonly LabelObstacle[];
      /** HUD panels (CSS px): a flight tag is nudged out from under them or dropped. */
      obstacles?: readonly LabelObstacle[];
    }
  ): void {
    this.hitTargets = [];

    const sorted = [...aircraft].sort((a, b) => {
      if (a.altitudeM !== b.altitudeM) return a.altitudeM - b.altitudeM;
      return camera.depthOf(a.x, a.y) - camera.depthOf(b.x, b.y);
    });

    const candidates: LabelCandidate[] = [];
    ctx.font = '600 11.5px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';

    for (const ac of sorted) {
      const visualAltM = ac.onGround ? 3.5 : Math.min(340, 8 + ac.altitudeM * 0.24);
      const pos = camera.worldToScreen(ac.x, ac.y, visualAltM);
      if (
        pos.sx < -110 ||
        pos.sx > camera.viewportW + 110 ||
        pos.sy < -110 ||
        pos.sy > camera.viewportH + 110
      ) {
        continue;
      }

      const isSelected = ac.id === opts.selectedId;
      const isHovered = ac.id === opts.hoveredId;
      const quad = isQuadEngine(ac.aircraftType);
      const heavy = isHeavyWidebody(ac.aircraftType);
      const baseScale = quad ? 1.38 : heavy ? 1.22 : 0.96;
      const zoomScale = Math.max(0.75, Math.min(2.2, camera.zoom * 5.2));
      const size = 12.5 * baseScale * zoomScale;
      const angRad = ((ac.heading - 90) * Math.PI) / 180 + camera.rotation;
      const livery = getAirlineLivery(ac.callsign, ac.airline);

      this.hitTargets.push({
        id: ac.id,
        sx: pos.sx,
        sy: pos.sy,
        radius: Math.max(17, size * 1.15),
      });

      // 1. Subtle airborne trail ribbon behind approaching/departing aircraft
      if (!ac.onGround && ac.speedKt > 80) {
        const trailLenPx = Math.min(82, size * 4.4);
        const tx = pos.sx - Math.cos(angRad) * trailLenPx;
        const ty = pos.sy - Math.sin(angRad) * trailLenPx;
        const tg = ctx.createLinearGradient(pos.sx, pos.sy, tx, ty);
        const trailCol =
          ac.phase === "approach"
            ? palette.night > 0.45
              ? "92, 200, 240"
              : "11, 110, 135"
            : palette.night > 0.45
              ? "245, 205, 110"
              : "255, 255, 255";
        tg.addColorStop(0, `rgba(${trailCol}, 0.42)`);
        tg.addColorStop(1, `rgba(${trailCol}, 0)`);
        ctx.save();
        ctx.strokeStyle = tg;
        ctx.lineWidth = Math.max(1.4, size * 0.14);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(pos.sx, pos.sy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Ground shadow cast at z = 0 offset by sun direction & altitude
      const shadowPos = camera.worldToScreen(
        ac.x + cast.dx * visualAltM,
        ac.y + cast.dy * visualAltM,
        0
      );
      const shadowAlpha = ac.onGround
        ? 0.36
        : Math.max(0.10, 0.34 - (visualAltM / 420) * 0.22) * cast.strength;
      ctx.save();
      ctx.translate(shadowPos.sx, shadowPos.sy);
      ctx.rotate(angRad);
      ctx.fillStyle = `rgba(8, 16, 26, ${shadowAlpha.toFixed(2)})`;
      this.traceAircraftSilhouette(ctx, size * (ac.onGround ? 0.96 : 0.88));
      ctx.fill();
      ctx.restore();

      // 3. Touchdown tire smoke puff when arriving aircraft flares/touches runway (altitude 0..22m)
      if (ac.phase === "approach" && ac.altitudeM > 0 && ac.altitudeM <= 24) {
        ctx.save();
        const puffAlpha = 0.35 * (1 - ac.altitudeM / 24);
        ctx.fillStyle = `rgba(240, 245, 252, ${puffAlpha.toFixed(2)})`;
        for (let p = 0; p < 3; p++) {
          const d = (p + 1) * size * 0.45;
          ctx.beginPath();
          ctx.arc(
            shadowPos.sx - Math.cos(angRad) * d,
            shadowPos.sy - Math.sin(angRad) * d,
            size * (0.18 + p * 0.09),
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
        ctx.restore();
      }

      // Vertical altitude guide line on selected airborne aircraft
      if (isSelected && !ac.onGround) {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle =
          palette.night > 0.45 ? "rgba(92, 200, 240, 0.65)" : "rgba(11, 110, 135, 0.65)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(pos.sx, pos.sy);
        ctx.lineTo(shadowPos.sx, shadowPos.sy);
        ctx.stroke();
        ctx.restore();
      }

      // 4. Airframe: real 3D model of the type, in the airline's colors
      const hr = (ac.heading * Math.PI) / 180;
      const dir = camera.toScreenGround(Math.sin(hr), -Math.cos(hr));
      const typeModel = aircraftModel(ac.aircraftType);
      const mdl = sharedModelSprites().library.get(typeModel);
      // A parked airliner gets a floor as well. Grounded models used raw `mdl.length * camera.zoom`,
      // so at the FRA default view an A320 came out about 12 px long and the review measured "there's
      // no livery at all, just generic monochrome symbols ... ~12 px is too small to show a tail logo
      // or a title", scoring the livery 1/10. 22 px is enough for the Emirates/Lufthansa tail field
      // to read as a colour (the same 3 px minimum that fixed the DXB lattice and ribs), applied
      // only when the model is rendering.
      const lengthPx = mdl
        ? (ac.onGround
            ? Math.max(mdl.length * camera.zoom, 22)
            : Math.max(mdl.length * camera.zoom, size * 1.6))
        : 0;
      const plane = mdl
        ? sharedModelSprites().get(typeModel, {
            angle: Math.atan2(dir.y, dir.x),
            pitch: camera.pitch,
            lift: camera.lift,
            ppm: quantisePpm(Math.min(8, Math.max(0.6, (lengthPx / mdl.length) * 2))),
            colors: {
              fuselage: livery.fuselage,
              belly: livery.belly,
              tail: livery.tail,
              tailAccent: livery.tailAccent,
              wings: livery.wings,
              engine: livery.engine,
            },
            tailPattern: livery.pattern,
            livery: `${livery.fuselage}${livery.tail}${livery.tailAccent}${livery.engine}`,
            night: palette.night > 0.35,
            lit: true,
          })
        : null;
      if (plane && mdl) {
        const sz = plane.radius * 2 * (lengthPx / mdl.length);
        ctx.drawImage(plane.sprite as CanvasImageSource, pos.sx - sz / 2, pos.sy - sz / 2, sz, sz);
        // Aircraft lights as carried in service: steady red/green/white position lights,
        // a flashing red beacon, white wingtip strobes when airborne or on the runway,
        // and landing/taxi light beams ahead of the nose.
        const k = lengthPx / (mdl.length * camera.zoom);
        const lamp = Math.max(lampLevel(palette.night), ac.onGround ? 0 : 0.35);
        const at = { x: ac.x, y: ac.y, z: visualAltM, fx: Math.sin(hr), fy: -Math.cos(hr), length: mdl.length, width: mdl.width, scale: k };
        const tipX = -mdl.length * 0.1;
        const half = mdl.width / 2;
        const wingZ = mdl.height * 0.22;
        if (lamp > 0.02) {
          const r = Math.max(0.5, mdl.length * 0.012);
          drawLampAt(ctx, camera, at, tipX, -half, wingZ, r, SCENE_LIGHTS.navPort, lamp);
          drawLampAt(ctx, camera, at, tipX, half, wingZ, r, SCENE_LIGHTS.navStarboard, lamp);
          drawLampAt(ctx, camera, at, -mdl.length * 0.5, 0, mdl.height * 0.4, r * 0.9, SCENE_LIGHTS.navWhite, lamp);
          const phase = (ac.x * 0.013 + ac.y * 0.007) % 1;
          if (flashOn(opts.nowSec, 1.2, 0.2, phase)) {
            drawLampAt(ctx, camera, at, 0, 0, mdl.height * 0.42, r * 1.3, SCENE_LIGHTS.obstruction, lamp);
          }
          const moving = !ac.onGround || ac.speedKt > 40;
          if (moving && (flashOn(opts.nowSec, 1.1, 0.07, phase) || flashOn(opts.nowSec, 1.1, 0.07, phase + 0.12))) {
            drawLampAt(ctx, camera, at, tipX, -half, wingZ, r * 2.2, SCENE_LIGHTS.strobe, 1);
            drawLampAt(ctx, camera, at, tipX, half, wingZ, r * 2.2, SCENE_LIGHTS.strobe, 1);
          }
          const beamOn = ac.phase === "approach" || ac.phase === "climb" || (ac.onGround && ac.speedKt > 3);
          const night = lampLevel(palette.night);
          if (beamOn && night > 0.02) {
            const nose = camera.worldToScreen(ac.x + at.fx * (mdl.length / 2) * k, ac.y + at.fy * (mdl.length / 2) * k, visualAltM);
            const reach = (ac.onGround ? 0.5 : 1) * SCENE_LIGHT_RULES.landingBeamLengthM * k * camera.zoom;
            drawBeam(ctx, camera, nose.sx, nose.sy, Math.atan2(dir.y, dir.x), reach, reach * 0.45, SCENE_LIGHTS.landing, night);
          }
        }
      } else {
      ctx.save();
      ctx.translate(pos.sx, pos.sy);
      ctx.rotate(angRad);

      // Dual landing light beams at dusk/night for active approaches, climbs, or taxi
      if (palette.night > 0.2 && (ac.phase === "approach" || ac.phase === "climb" || ac.onGround)) {
        const beamLen = ac.onGround ? size * 2.1 : size * 3.1;
        const beam = ctx.createLinearGradient(size * 0.72, 0, beamLen, 0);
        beam.addColorStop(0, `rgba(255, 248, 215, ${(0.58 * palette.night).toFixed(2)})`);
        beam.addColorStop(1, "rgba(255, 248, 215, 0)");
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(size * 0.72, -size * 0.14);
        ctx.lineTo(beamLen, -size * 0.56);
        ctx.lineTo(beamLen, size * 0.56);
        ctx.lineTo(size * 0.72, size * 0.14);
        ctx.closePath();
        ctx.fill();
      }

      // Swept main wings with subtle leading-edge highlight & winglets
      ctx.fillStyle = livery.wings;
      ctx.beginPath();
      ctx.moveTo(size * 0.18, 0);
      ctx.lineTo(-size * 0.22, -size * 0.96);
      ctx.lineTo(-size * 0.38, -size * 0.90);
      ctx.lineTo(-size * 0.14, 0);
      ctx.lineTo(-size * 0.38, size * 0.90);
      ctx.lineTo(-size * 0.22, size * 0.96);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(25, 38, 52, 0.24)";
      ctx.lineWidth = 0.7;
      ctx.stroke();

      // Winglets painted in airline tail accent
      ctx.fillStyle = livery.tail;
      ctx.fillRect(-size * 0.34, -size * 0.96, size * 0.14, size * 0.08);
      ctx.fillRect(-size * 0.34, size * 0.88, size * 0.14, size * 0.08);

      // Underwing engine nacelles (2 engines vs 4 engines for A380/B747)
      ctx.fillStyle = livery.engine;
      const engineOffsets = quad ? [0.34, 0.62] : [0.38];
      for (const frac of engineOffsets) {
        const ex = size * (0.08 - frac * 0.32);
        const ey = size * frac;
        const ew = size * 0.22;
        const eh = size * 0.10;
        ctx.beginPath();
        ctx.roundRect(ex - ew * 0.4, -ey - eh / 2, ew, eh, 1.5);
        ctx.roundRect(ex - ew * 0.4, ey - eh / 2, ew, eh, 1.5);
        ctx.fill();
      }

      // Horizontal stabilizer
      ctx.fillStyle = livery.wings;
      ctx.beginPath();
      ctx.moveTo(-size * 0.54, 0);
      ctx.lineTo(-size * 0.80, -size * 0.38);
      ctx.lineTo(-size * 0.90, -size * 0.34);
      ctx.lineTo(-size * 0.74, 0);
      ctx.lineTo(-size * 0.90, size * 0.34);
      ctx.lineTo(-size * 0.80, size * 0.38);
      ctx.closePath();
      ctx.fill();

      // 3D cylindrical shaded fuselage
      const fuseGrad = ctx.createLinearGradient(0, -size * 0.18, 0, size * 0.18);
      fuseGrad.addColorStop(0, livery.fuselage);
      fuseGrad.addColorStop(0.55, livery.fuselage);
      fuseGrad.addColorStop(1, livery.belly);
      ctx.fillStyle = fuseGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, size * 0.88, size * 0.175, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(22, 34, 48, 0.34)";
      ctx.lineWidth = 0.8;
      ctx.stroke();

      drawTailPattern(ctx, livery.pattern ?? 0, -size * 0.88, -size * 0.10, size * 0.34, size * 0.20, livery.tail, livery.tailAccent);

      // Cockpit windshield visor
      ctx.fillStyle = "#162638";
      ctx.beginPath();
      ctx.arc(size * 0.67, 0, size * 0.095, -Math.PI * 0.58, Math.PI * 0.58);
      ctx.fill();

      // Navigation lights (port red / starboard green), red fuselage anti-collision beacon, tail strobe
      if (palette.night > 0.18 || !ac.onGround) {
        const strobe = Math.sin(opts.nowSec * 6.8 + ac.x * 0.01) > 0.86;
        const redBeacon = Math.sin(opts.nowSec * 4.2 + ac.y * 0.01) > 0.72;
        ctx.fillStyle = "#FF4D4F";
        ctx.beginPath();
        ctx.arc(-size * 0.28, -size * 0.92, 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#4ADE9B";
        ctx.beginPath();
        ctx.arc(-size * 0.28, size * 0.92, 1.6, 0, Math.PI * 2);
        ctx.fill();
        if (redBeacon) {
          ctx.fillStyle = "rgba(255, 70, 70, 0.92)";
          ctx.beginPath();
          ctx.arc(size * 0.05, 0, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        if (strobe) {
          ctx.fillStyle = "#FFFFFF";
          ctx.beginPath();
          ctx.arc(-size * 0.88, 0, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
      }

      // Selection ring
      if (isSelected || isHovered) {
        ctx.save();
        ctx.strokeStyle = palette.night > 0.45 ? "#5CC8F0" : "#0B6E87";
        ctx.lineWidth = isSelected ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.arc(pos.sx, pos.sy, Math.max(18, size * 1.15), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Label candidate (omit empty callsign to avoid leading separator dot)
      const altTag = ac.onGround ? "TAXI" : `${ac.altitudeM}m`;
      const csClean = ac.callsign?.trim() || "";
      const typeClean = ac.aircraftType?.trim() || "";
      // Flight number only; the full line (type, altitude) appears on hover or selection.
      const label =
        isSelected || isHovered
          ? [csClean, typeClean, altTag].filter(Boolean).join(" · ")
          : csClean || typeClean || altTag;
      const tw = ctx.measureText(label).width + 12;
      candidates.push({
        id: ac.id,
        text: label,
        px: pos.sx,
        py: pos.sy - Math.max(18, size * 0.95),
        width: tw,
        height: 17,
        priority: isSelected ? 1000 : isHovered ? 900 : ac.source === "adsb" ? 680 : 420,
        isSelected,
      });
    }

    const placed = keepTagsClear(
      resolveNonOverlappingLabels(candidates, 4),
      [...(opts.avoid ?? []), ...(opts.obstacles ?? [])],
      camera.viewportW,
      camera.viewportH
    );
    ctx.save();
    ctx.font = '600 11.5px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (const lbl of placed) {
      if (!lbl.isSelected) {
        ctx.lineWidth = 3;
        ctx.strokeStyle = palette.labelHalo;
        ctx.strokeText(lbl.text, lbl.px, lbl.py + 0.5);
        ctx.fillStyle = palette.labelText;
        ctx.fillText(lbl.text, lbl.px, lbl.py + 0.5);
        continue;
      }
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
    ctx.moveTo(size * 0.86, 0);
    ctx.lineTo(size * 0.16, -size * 0.12);
    ctx.lineTo(-size * 0.24, -size * 0.94);
    ctx.lineTo(-size * 0.38, -size * 0.88);
    ctx.lineTo(-size * 0.16, -size * 0.12);
    ctx.lineTo(-size * 0.56, -size * 0.10);
    ctx.lineTo(-size * 0.86, -size * 0.36);
    ctx.lineTo(-size * 0.90, 0);
    ctx.lineTo(-size * 0.86, size * 0.36);
    ctx.lineTo(-size * 0.56, size * 0.10);
    ctx.lineTo(-size * 0.16, size * 0.12);
    ctx.lineTo(-size * 0.38, size * 0.88);
    ctx.lineTo(-size * 0.24, size * 0.94);
    ctx.lineTo(size * 0.16, size * 0.12);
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
