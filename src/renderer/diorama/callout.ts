import { pickLocale } from "../../i18n";
import type { DioramaCamera } from "../../core/camera";
import type { ResolvedMapPalette } from "../palette";
import { heightScale } from "./geometry";
import { sceneOverlay, SCENE_TYPE } from "../../design-system/scene-tokens";

export interface CalloutTarget {
  title: [string, string];
  detail: [string, string];
  x: number;
  y: number;
  z: number;
  ring?: [number, number][];
  noExaggeration?: boolean;
}

const TITLE_FONT = SCENE_TYPE.title;
const DETAIL_FONT = SCENE_TYPE.detail;

/** Info card pinned to a map feature: roof outline, leader line and a two-line label. */
export function drawCallout(
  ctx: CanvasRenderingContext2D,
  camera: DioramaCamera,
  palette: ResolvedMapPalette,
  target: CalloutTarget,
  nowSec: number
): void {
  const ui = sceneOverlay(palette.night, palette.dusk);
  const accent = ui.accent;
  const hs = target.noExaggeration ? 1 : heightScale(camera.zoom);
  const z = target.z * hs;

  ctx.save();
  if (target.ring && target.ring.length > 2) {
    const up = camera.upVector();
    ctx.save();
    camera.applyGroundTransform(ctx);
    ctx.beginPath();
    target.ring.forEach((p, i) => {
      const x = p[0] + up.ux * z;
      const y = p[1] + up.uy * z;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = ui.accentSoft;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1.6, 2.2 / camera.zoom) * (1 + Math.sin(nowSec * 4) * 0.08);
    ctx.stroke();
    ctx.restore();
  }

  const anchor = camera.worldToScreen(target.x, target.y, z);
  const title = pickLocale(target.title[0], target.title[1]);
  const detail = pickLocale(target.detail[0], target.detail[1]);
  ctx.font = TITLE_FONT;
  const tw = ctx.measureText(title).width;
  ctx.font = DETAIL_FONT;
  const dw = ctx.measureText(detail).width;
  const w = Math.max(tw, dw) + 20;
  const h = 40;
  const bx = Math.max(8, Math.min(camera.viewportW - w - 8, anchor.sx - w / 2));
  const by = Math.max(8, anchor.sy - 30 - h);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(anchor.sx, anchor.sy);
  ctx.lineTo(anchor.sx, by + h);
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(anchor.sx, anchor.sy, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = ui.panel;
  ctx.beginPath();
  ctx.roundRect(bx, by, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = TITLE_FONT;
  ctx.fillStyle = ui.textPrimary;
  ctx.fillText(title, bx + 10, by + 14);
  ctx.font = DETAIL_FONT;
  ctx.fillStyle = ui.textSecondary;
  ctx.fillText(detail, bx + 10, by + 28.5);
  ctx.restore();
}
