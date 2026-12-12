import { LDM_STRIDE, ModelLibrary, type LdmModel } from "./ldm";
import { isFullQuality } from "../render-quality";

/**
 * Turns 3D vehicle models into sprites for the 2D scene. A model is rendered
 * once per (heading bucket, camera tilt, livery, size) with a small WebGL
 * pass that uses exactly the diorama camera's orthographic tilt, then reused
 * as a bitmap. Per frame the scene only blits sprites.
 */

export type Sprite = HTMLCanvasElement | OffscreenCanvas;

export interface SpriteRequest {
  /** Direction the model's nose points, in screen-ground axes (radians, 0 = screen right, clockwise). */
  tailPattern?: number;
  angle: number;
  /** Camera ground compression cos(tilt) and height lift sin(tilt). */
  pitch: number;
  lift: number;
  /** Sprite resolution in pixels per meter (quantised by the caller for cache reuse). */
  ppm: number;
  /** Heading buckets per turn (default 72 = 5 degrees). */
  buckets?: number;
  /** Stretch to a real vessel's size: multipliers along length, width, height. */
  scale?: [number, number, number];
  /** Slot name -> '#rrggbb' overrides (livery). */
  colors?: Readonly<Record<string, string>>;
  night?: boolean;
  /** Landmarks use the static layer's sun-correct shadow instead. */
  shadow?: boolean;
  /**
   * Direction the model's own cast shadow falls, as a screen-ground offset per metre of height
   * (x right, y toward the viewer on the tilted plane). Callers pass the scene sun rotated by
   * `camera.toScreenGround(cast.dx, cast.dy)`, so a sprite baked under one sun is never reused
   * under another. Omitted: the old fixed 0.30 / 0.22 offset.
   */
  cast?: { dx: number; dy: number };
  /** At night, glass glows from lit interiors (buses, trains, ships, airliners). Cars keep dark glass. */
  lit?: boolean;
  /**
   * How much the model keeps its own colour under port floodlighting at night (0 = the old, fully
   * darkened look, 1 = lit as if standing in floodlight). Quay cranes pass 1: a working terminal
   * is lit all night, and a crane silhouette that reads as dark water hides the whole quay row.
   */
  nightLift?: number;
  /** Cache key for the livery (colors are not hashed per frame). */
  livery?: string;
  /**
   * Largest sprite edge in pixels (default 1024). Large architectural landmarks pass up to 2048 so
   * a 300 m building keeps its facade detail at close zoom; they are baked without supersampling.
   */
  maxPx?: number;
}

export interface SpriteResult {
  sprite: Sprite;
  /** Half-size of the sprite in meters: draw it centred, spanning 2 * radius * metersToPixels. */
  radius: number;
}

/**
 * Opacity of a "clear" slot (glazed station shed roofs). Low enough that a train under the roof
 * reads through it, high enough that the roof plane and its ribs still read as a roof.
 */
// 0.22, not 0.34. At 0.34 the Zurich shed still cut a standing train into disconnected fragments -
// "the shed roof cuts the train into disconnected pieces" (review of the buf-fer-end change) - because
// each clear pane darkens the car under it. The roof stays visibly glazed, it just lets more of the
// train through.
export const CLEAR_GLASS_ALPHA = 0.22;

const VS = `
attribute vec3 aPos;
attribute vec3 aNrm;
attribute float aSlot;
uniform vec3 uMin;
uniform vec3 uSize;
uniform vec3 uScale;
uniform vec2 uRot;
uniform vec2 uView;
uniform float uInvRadius;
uniform mediump float uShadow;
/** Screen-ground offset of a model's cast shadow per metre of height (sun direction, rotated). */
uniform vec2 uCast;
uniform mediump float uNight;
uniform float uLit;
uniform float uLift;
uniform vec3 uColors[24];
uniform float uKinds[24];
// 0 = opaque slots only, 1 = translucent "clear" slots only, -1 = every slot (shadow pass).
uniform float uPass;
uniform vec4 uTailBounds;
uniform vec2 uTailSlots;
varying mediump vec2 vTailUV;
varying mediump float vTail;
varying mediump vec4 vColor;
void main() {
  vec3 p = (uMin + (aPos + 32767.0) / 65534.0 * uSize) * uScale;
  vTailUV = vec2((p.x / uScale.x - uTailBounds.x) / uTailBounds.z, (p.z / uScale.z - uTailBounds.y) / uTailBounds.w);
  vTail = (abs(aSlot - uTailSlots.x) < 0.1 || abs(aSlot - uTailSlots.y) < 0.1) ? 1.0 : 0.0;
  float height = p.z;
  if (uShadow > 0.5) { p.x += 0.0; p.z = 0.0; }
  // Model +X forward, +Y left -> screen-ground axes (x right, y toward the viewer).
  vec2 g = vec2(p.x * uRot.x + p.y * uRot.y, p.x * uRot.y - p.y * uRot.x);
  if (uShadow > 0.5) {
    // Cap the throw at twice the height: the sprite radius is sized for that, and a 14-degree sun
    // would otherwise stretch a 50 m crane's shadow 200 m across the bake.
    vec2 sc = uCast;
    float sl = length(sc);
    if (sl > 2.0) sc *= 2.0 / sl;
    g += sc * height;
  }
  float sx = g.x;
  float sy = g.y * uView.x - p.z * uView.y;
  float near = g.y * uView.y + p.z * uView.x;
  gl_Position = vec4(sx * uInvRadius, -sy * uInvRadius, -near * uInvRadius * 0.5, 1.0);
  if (uShadow > 0.5) { vColor = vec4(0.0, 0.0, 0.0, uNight > 0.5 ? 0.14 : 0.34); return; }

  vec3 n = normalize(aNrm / uScale);
  vec3 nv = vec3(n.x * uRot.x + n.y * uRot.y, n.x * uRot.y - n.y * uRot.x, n.z);
  vec3 light = normalize(vec3(-0.46, -0.36, 0.81));
  float diff = max(dot(nv, light), 0.0);
  int slot = int(aSlot + 0.5);
  vec3 base = uColors[slot];
  float kind = uKinds[slot];
  // The diffuse floor was 0.50, which put a shaded face below the glass slot: MetLife's precast
  // #cfcaba came out (103,101,93) against its own #5a6068 glazing at (67,72,78) - the concrete darker
  // than the windows, the opposite of the real strip-window elevation, and the reason the tower kept
  // reading as a black slab after #366 lightened the materials ("MetLife is still near-black with a
  // dark window grid"). Raising the floor to 0.62 keeps the sun/shade contrast but stops a shaded
  // stone or concrete face from falling under dark glazing.
  //
  // The 0.50 gain was then too flat to separate the faces of a low-poly tower. MetLife's plan is an
  // octagon, but at 0.50 the eight facets came out within a few levels of each other and the re-review
  // read the result as "MetLife is drawn as a cylinder" (2026-12-11, x 690-790 y 145-365) even though
  // the baked model is an octagonal prism. 0.62 keeps every facet inside the same value band while
  // giving an adjacent pair a visible step.
  float shade = 0.62 + 0.62 * diff + 0.08 * nv.z;
  vec3 c = base * shade;
  if (kind > 0.5 && kind < 1.5) {
    // Glass: dark, with a sky highlight on faces turned upward and toward the light.
    vec3 h = normalize(light + vec3(0.0, uView.y, uView.x));
    float spec = pow(max(dot(nv, h), 0.0), 10.0);
    // Daylight glazing lifted from 0.75 to 0.92 at the shaded end. With base #5a6068 the old floor
    // drew (68,72,78) lum 72, measured on the MetLife tower across 741 px - the tower's window grid
    // was still the darkest thing in the scene next to shaded concrete at lum 125, which is the
    // opposite of the real strip-window elevation where the glazing reads only a little under the
    // precast. 0.92 puts a shaded window at (83,88,96) lum 89, still clearly below the concrete but no
    // longer a black grid.
    c = base * (0.92 + 0.28 * diff) + vec3(0.55, 0.68, 0.80) * (0.18 * max(nv.z, 0.0) + 0.55 * spec);
    // Lit glazing at night warms, it does not turn stone-coloured. The mix was 0.55 of the way to
    // (1.0,0.84,0.55), which on a glass tower painted the whole facade tan: a night review of the GCT
    // scene measured One Vanderbilt's body as "about #8c7652 ... the glass tower also turns tan at
    // night, as if it were limestone", while its own nightColors are all blue-grey (#4a5560..#7d858e).
    // 0.28 keeps the warm interior glow without losing the glazing, and the nightColors slots still
    // set the unlit base.
    if (uNight > 0.5) c = uLit > 0.5 ? mix(c * 0.72, vec3(1.0, 0.84, 0.55), 0.28) : c * 0.4;
  } else if (kind > 1.5 && kind < 2.5) {
    c = uNight > 0.5 ? base * 1.3 : base * (0.72 + 0.3 * diff);
  } else if (kind > 2.5 && kind < 3.5) {
    c = base * (0.62 + 0.4 * diff);
    if (uNight > 0.5) c *= 0.7;
  } else if (kind > 3.5) {
    // Clear roof glazing (station sheds). A flat pale fill read as a wireframe grid laid over the
    // tracks rather than as glass: "it reads as a hatched or wireframe overlay rather than a glass
    // roof... no frame, no visible edge, no reflection and no tint change at the borders" (Zurich
    // review of the newly translucent Wannerhalle). Glass needs a sky sheen that changes with the
    // facing, so the slope and the ridge line separate, plus a cool tint that keeps it distinct from
    // the grey platforms below it.
    float fres = pow(1.0 - max(nv.z, 0.0), 2.0);          // grazing faces reflect most
    c = base * (0.86 + 0.14 * diff) + vec3(0.34, 0.44, 0.56) * (0.16 + 0.34 * max(nv.z, 0.0))
        + vec3(0.72, 0.80, 0.90) * 0.22 * fres;
    if (uNight > 0.5) c = uLit > 0.5 ? mix(base * 0.35, vec3(1.0, 0.86, 0.60), 0.35) : base * 0.3;
  } else if (uNight > 0.5) {
    // 0.62/0.66/0.78, not 0.40/0.45/0.58. A white Swiss body (#E8EBEB) fell to ~0.36-0.53 at night -
    // darker than the platform roofs and the ballast - so the trains vanished into the station
    // ("night is clearly worse... the train has no lights or bright outline, so it disappears into the
    // dark tracks" - Zurich review). Station floodlighting does keep a standing train readable in real
    // life, so the body keeps its form at night while the window band does the rest.
    c *= vec3(0.62, 0.66, 0.78);
  }
  if (uNight > 0.5 && uLift > 0.0) {
    // Port lighting: floodlights keep the steel readable, a little warm and cool-mixed.
    vec3 lit = base * (0.58 + 0.30 * diff + 0.10 * nv.z) * vec3(0.94, 0.97, 1.06);
    c = mix(c, lit, uLift);
  }
  bool clear = kind > 3.5;
  if ((uPass > 0.5 && !clear) || (uPass > -0.5 && uPass < 0.5 && clear)) {
    // Not this pass: push the vertex outside the clip volume.
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vColor = vec4(0.0);
    return;
  }
  // Clear glazing keeps about a third of its colour, so what stands under it shows through.
  float a = clear ? ${CLEAR_GLASS_ALPHA.toFixed(2)} : 1.0;
  // The blended pass uses gl.blendFunc(ONE, ONE_MINUS_SRC_ALPHA), which expects PREMULTIPLIED colour.
  // Handing it (c, a) with full-brightness c made the glass composite at close to full strength - the
  // roof stayed opaque over the platforms and no train under it could be seen ("the roof is
  // effectively opaque: you can't see platforms or tracks through it either", Zurich review of the
  // newly clear Wannerhalle). Multiplying the colour by the alpha here is the premultiply that
  // blendFunc(ONE, ...) requires.
  vColor = clear ? vec4(min(c, vec3(1.0)) * a, a) : vec4(min(c, vec3(1.0)), a);
}`;

const FS = `
precision mediump float;
varying mediump vec4 vColor;
varying mediump vec2 vTailUV;
varying mediump float vTail;
uniform float uPattern;
uniform mediump float uShadow;
uniform mediump float uNight;
uniform vec3 uTailBase;
uniform vec3 uTailAccent;
void main() {
  vec3 c = vColor.rgb;
  if (uPattern > 0.5 && vTail > 0.99 && uShadow < 0.5) {
    vec2 uv = vTailUV;
    // Fin bounding coordinates. Same pattern on both physical sides; camera rotates the mesh.
    vec2 q = (uv - vec2(0.49, 0.52)) / vec2(0.23, 0.30);
    float d = length(q);
    vec3 ink = uTailBase;
    if (uPattern < 1.5) { // navy Taegeuk approximation, two offset lobes
      if (d < 1.0 && (q.y > 0.0 || length(q-vec2(-0.4,0.0)) < 0.6)) ink = uTailAccent;
      if (length(q-vec2(0.4,0.0)) < 0.40) ink = uTailBase;
    } else if (uPattern < 2.5) { // Asiana saekdong diagonal ribbons
      float t = uv.x + uv.y * 0.55;
      if (t > .55) ink = vec3(.90,.10,.17);
      if (t > .82) ink = vec3(1.0,.73,.07);
      if (t > 1.07) ink = vec3(.12,.33,.61);
    } else if (uPattern < 3.5) { // Emirates UAE flag, red leading edge
      // The flag was drawn edge to edge, so it covered the whole fin and the gold tail (#C89B3C)
      // never showed: the review measured "the tail mark is too small and muddled to read as the UAE
      // flag, and there's no gold at all". On the real fin the gold field is most of the tail and the
      // flag sits in the upper part, so the bands now fill only the top 55 % and leave the gold below.
      ink = uv.y > .78 ? vec3(0.0,.60,.28) : uv.y > .68 ? vec3(1.0) : vec3(.03);
      if (uv.y > .55 && uv.x > .72 + .12*uv.y) ink = uTailAccent;
    } else if (uPattern < 4.5) { // BA flowing Union flag cue, not rectangular flag art
      float t = uv.y - .60*uv.x;
      if (abs(t-.13) < .14 || abs(uv.y+.55*uv.x-.82) < .09) ink = vec3(1.0);
      if (abs(t-.13) < .065) ink = uTailAccent;
    } else if (uPattern < 5.5 || (uPattern > 7.5 && uPattern < 8.5)) {
      // JAL red circular crane / LH white or classic yellow crane in ring. Geometric approximation.
      if (d < 1.0 && d > .78) ink = uTailAccent;
      if (abs(q.y-.25*abs(q.x)) < .13 && abs(q.x) < .78) ink = uTailAccent;
      if (length(q-vec2(.22,.16)) < .18) ink = uTailAccent;
    } else if (uPattern < 6.5) { // ANA white angled lettering cue plus cyan stripe
      if (uv.x + uv.y*.25 > .80) ink = uTailAccent;
      if (uv.y > .36 && uv.y < .62 && mod(uv.x*12.0+uv.y*3.0, 2.0) < .6) ink = vec3(1.0);
    } else if (uPattern < 7.5) { // AF diagonal tricolour
      float t = uv.x + uv.y*.42;
      if (t > .40 && t < .65) ink = vec3(.0,.12,.35);
      if (t > .72 && t < .89) ink = uTailAccent;
    } else if (uPattern < 9.5) { // Delta red widget
      if (uv.y > .20 && uv.y < .87 && abs(uv.x-.50) < (.90-uv.y)*.43) ink = uTailAccent;
    } else if (uPattern < 10.5) { // one of JetBlue's many patterned tails, stylised mosaic
      if (mod(floor(uv.x*7.0)+floor(uv.y*6.0),3.0) < 1.0) ink = uTailAccent;
    } else if (uPattern < 11.5) { // American red/white stripes and blue field
      ink = mod(floor(uv.y*10.0),2.0) < 1.0 ? uTailAccent : vec3(.95);
      if (uv.x > .52 && uv.y > .42) ink = vec3(.08,.28,.55);
    } else if (uPattern < 12.5) { // United globe grid
      if (d < 1.0 && (abs(mod(q.x*4.0,1.0)-.5)<.12 || abs(mod(q.y*4.0,1.0)-.5)<.12)) ink = uTailAccent;
    } else if (uPattern < 13.5) { // Singapore golden bird cue (not exact logo)
      if (abs(uv.y - (.22 + uv.x*.64)) < .10 && uv.x > .18 && uv.x < .8) ink = uTailAccent;
      if (uv.y > .55 && uv.y < .72 && uv.x > .4 && uv.x < .72) ink = uTailAccent;
    } else if (uPattern < 14.5) { // Scoot slanted black wordmark cue
      if (abs(uv.y - (.42 + uv.x*.16)) < .08 && uv.x > .12 && uv.x < .85) ink = uTailAccent;
    } else if (uPattern < 15.5) { // LATAM: two coral bands rising aft on indigo
      float t = uv.y + .14*uv.x;
      if ((t > .80 && t < .93) || (t > .42 && t < .56)) ink = uTailAccent;
    } else if (uPattern < 16.5) { // GOL: curved grey wedge along the leading edge
      if (uv.y > .10 && uv.y < .78 && uv.x < .36*(1.0-pow((uv.y-.10)/.68,1.6))) ink = uTailAccent;
      if (uv.y > .10 && uv.y < .78 && uv.x < .18*(1.0-(uv.y-.10)/.68)) ink = vec3(.91);
    } else if (uPattern < 17.5) { // Azul: pixel mosaic of cyan/green/yellow/orange/magenta tiles
      vec2 cell = floor(uv / .07);
      vec2 c0 = uv / .07 - cell;
      if (uv.x > .45 && uv.x < .86 && uv.y > .29 && uv.y < .56 && c0.x < .82 && c0.y < .82) {
        float k = mod(cell.x*3.0 + cell.y*5.0, 6.0);
        if (mod(cell.x + cell.y*2.0, 3.0) < 2.0)
          ink = k < 1.0 ? vec3(.12,.71,.85) : k < 2.0 ? vec3(.09,.66,.55) : k < 3.0 ? vec3(.42,.75,.29)
              : k < 4.0 ? vec3(.95,.83,.11) : k < 5.0 ? vec3(.95,.54,.12) : vec3(.82,.19,.49);
      }
    } else if (uPattern > 17.5 && uPattern < 18.5) { // Turkish Airlines: white disc, red wild-goose cue
      if (d < 1.0) ink = vec3(1.0);
      if (d < .82 && abs(q.y - .55*q.x - .05) < .16 && q.x > -.7 && q.x < .6) ink = uTailBase;
      if (d < .82 && length(q - vec2(.42,.36)) < .14) ink = uTailBase;
    } else if (uPattern > 18.5 && uPattern < 19.5) { // Pegasus yellow-orange fin sweeping to red
      float t = uv.y*.85 + uv.x*.25;
      if (t < .55) ink = vec3(.94,.49,.0);
      if (t < .30) ink = uTailAccent;
    } else if (uPattern > 19.5 && uPattern < 20.5) { // AJet bright blue "A" mark on navy
      float ax = abs(uv.x - .52);
      if (uv.y > .2 && uv.y < .82 && abs(ax - (uv.y-.2)*.36) < .07) ink = uTailAccent;
      if (abs(uv.y - .42) < .05 && ax < (uv.y-.2)*.36) ink = uTailAccent;
    } // Unassigned ids keep the plain tail colour rather than borrowing another airline's mark.
    float shade = uNight > .5 ? .45 : .88;
    c = ink * shade;
  }
  gl_FragColor = vec4(c * vColor.a, vColor.a);
}`;

const MAX_SLOTS = 24;
const SUPERSAMPLE = 2;
const MAX_SPRITE_PX = 1024;
const PIXEL_BUDGET = 18_000_000;
/**
 * CPU time a frame may spend baking new sprites before the cache serves the closest sprite it
 * already has (another resolution or a neighbouring heading) and leaves the rest to later frames.
 * Every bake is a WebGL draw plus a read back into a 2D canvas, which waits for the GPU. Without a
 * cap, crossing a zoom quantum re-baked every vehicle in one frame (0.3-0.9 s stalls measured on
 * Seoul Station while zooming, 2026-12-12).
 */
const FRAME_BAKE_BUDGET_MS = 6;
/** Past this a frame bakes nothing more, even a sprite with no stand-in (the caller draws its fallback). */
const FRAME_BAKE_HARD_MS = 24;
/**
 * Bakes per frame before a cached stand-in is preferred. The time budget above only sees the CPU side;
 * every bake also allocates a GPU-backed canvas, and at Seoul Station a zoom-out baked ~25 sprites a
 * frame inside 6 ms of script while the GPU process spent most of each frame creating shared images.
 */
const FRAME_BAKE_MAX_COUNT = 6;

let deviceScale = 1;

/** Device pixels per CSS pixel the sprites were last sized for. */
export function spriteDeviceScale(): number {
  return deviceScale;
}

/** Device pixels per CSS pixel of the main canvas, set by the app when it sizes the canvas. */
export function setSpriteDeviceScale(dpr: number): void {
  deviceScale = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
}

/**
 * Raster pixels per metre a sprite needs when it is drawn at `cssPxPerM` CSS pixels per metre:
 * the device pixels it covers with 1.5x headroom (never below the old 2x of CSS pixels), so it is
 * never magnified and never baked far larger than it is shown.
 */
export function spriteOversample(): number {
  return Math.max(2, deviceScale * 1.5);
}

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Result of `spriteCastFor`: the sun's shadow offset already in screen-ground axes. */
export interface SpriteCast {
  dx: number;
  dy: number;
}

/**
 * Rotate the scene sun's world-space shadow offset (metres of shadow per metre of height, x east,
 * y south) into the screen-ground axes a model sprite is baked in. Returns undefined when there is
 * no sun (night) so the bake keeps its cache key clean.
 */
export function spriteCastFor(
  cast: { dx: number; dy: number; strength?: number } | undefined,
  toScreenGround: (dx: number, dy: number) => { x: number; y: number }
): SpriteCast | undefined {
  if (!cast) return undefined;
  // `shadowCast` already returns strength 0 with the sun below the horizon, but only the direction
  // reached the sprite, so cranes and ships threw a shadow at 06:00 in December with the sun still
  // 10 deg under the horizon (2026-12-07 Busan review of this change). A zero-strength cast draws
  // nothing.
  if (cast.strength !== undefined && cast.strength <= 0) return undefined;
  const v = toScreenGround(cast.dx, cast.dy);
  if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) return undefined;
  if (v.x === 0 && v.y === 0) return undefined;
  return { dx: v.x, dy: v.y };
}

/** Half-extent (meters) a model can cover on screen at any heading, including its cast shadow. */
export function spriteRadius(
  model: LdmModel,
  scale: readonly [number, number, number] = [1, 1, 1],
  cast?: { dx: number; dy: number }
): number {
  const hx = Math.max(Math.abs(model.min[0]), Math.abs(model.max[0])) * scale[0];
  const hy = Math.max(Math.abs(model.min[1]), Math.abs(model.max[1])) * scale[1];
  const hz = model.max[2] * scale[2];
  // A low sun throws a shadow longer than the old fixed 1.05 body radii. The sprite must grow with it
  // or the far end is clipped, but a shadow four times a model's height would also shrink every
  // sprite's pixels-per-metre, so the baked shadow is capped at 2x (see bake()).
  const reach = Math.max(1.05, Math.min(2, cast ? Math.hypot(cast.dx, cast.dy) : 0));
  return Math.hypot(hx, hy) + hz * reach + 0.5;
}

/** Quantise pixels-per-meter to half-octave steps so nearby zoom levels share sprites. */
export function quantisePpm(ppm: number): number {
  const step = Math.round(Math.log2(Math.max(0.05, ppm)) * 2) / 2;
  return Math.pow(2, step);
}

/**
 * Key shared by every bake of one model with one paint and lighting, whatever the camera pitch,
 * the model stretch or the livery's stretch suffix (`LINE/1.35`). Bakes in a family can stand in for
 * each other for a frame while the exact bake waits for the per-frame budget.
 */
export function spriteFamilyKey(name: string, req: SpriteRequest, buckets: number): string {
  const livery = (req.livery ?? "").replace(/\/\d+(\.\d+)?$/, "");
  return [
    name,
    livery,
    req.tailPattern ?? 0,
    buckets,
    req.shadow === false ? 0 : 1,
    req.night ? `${req.lit ? 2 : 1}.${Math.round((req.nightLift ?? 0) * 20)}` : 0,
    req.colors
      ? Object.keys(req.colors)
          .sort()
          .map((k) => `${k}=${req.colors![k]}`)
          .join(",")
      : "",
    req.maxPx ?? 0,
  ].join("|");
}

export class ModelSprites {
  readonly library: ModelLibrary;
  private gl: WebGLRenderingContext | null = null;
  private glCanvas: HTMLCanvasElement | OffscreenCanvas | null = null;
  private program: WebGLProgram | null = null;
  private failed = false;
  private readonly buffers = new Map<string, WebGLBuffer>();
  private readonly cache = new Map<string, { result: SpriteResult; pixels: number; base: string; family: string; bucket: number; buckets: number; ppm: number }>();
  /** Cache keys by everything except resolution and heading, to find a stand-in sprite quickly. */
  private readonly variants = new Map<string, Set<string>>();
  private frameBakeMs = 0;
  private frameBakes = 0;
  /** Sprites served as stand-ins because the frame's bake budget was spent (debug counter). */
  standIns = 0;
  private pixels = 0;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private attribs = { pos: 0, nrm: 1, slot: 2 };

  constructor(library = new ModelLibrary()) {
    this.library = library;
  }

  private baked = 0;

  /** With ?debug=models in the URL, mirror the baker's state into a hidden element for inspection. */
  private report(text: string): void {
    if (typeof document === "undefined" || !/[?&]debug=models/.test(globalThis.location?.search ?? "")) return;
    let el = document.getElementById("ld-model-debug");
    if (!el) {
      el = document.createElement("output");
      el.id = "ld-model-debug";
      el.hidden = true;
      document.body.appendChild(el);
    }
    el.textContent = text;
  }

  private readonly debugStats = typeof document !== "undefined" && /[?&]debug=models/.test(globalThis.location?.search ?? "");

  /** With ?debug=models, bake counts per model and sprite edge in `window.__ldSprites` (performance work). */
  private tally(name: string, px: number): void {
    if (!this.debugStats) return;
    const g = globalThis as unknown as { __ldSprites?: { byModel: Record<string, number>; pixels: number; size: number } };
    g.__ldSprites ??= { byModel: {}, pixels: 0, size: 0 };
    (g.__ldSprites as { standIns?: number }).standIns = this.standIns;
    const k = `${name}@${px}`;
    g.__ldSprites.byModel[k] = (g.__ldSprites.byModel[k] ?? 0) + 1;
    g.__ldSprites.pixels = this.pixels;
    g.__ldSprites.size = this.cache.size;
  }

  get cachedSprites(): number {
    return this.cache.size;
  }

  /** Sprite for a model, or null while the model is loading or when WebGL is unavailable. */
  get(name: string, req: SpriteRequest): SpriteResult | null {
    const buckets = req.buckets ?? 72;
    const bucket = ((Math.round((req.angle / (Math.PI * 2)) * buckets) % buckets) + buckets) % buckets;
    const scale = req.scale ?? [1, 1, 1];
    const base = [
      name,
      req.livery ?? "",
      req.tailPattern ?? 0,
      buckets,
      Math.round(req.pitch * 50),
      req.shadow === false ? "no-shadow" : "shadow",
      req.cast ? `${req.cast.dx.toFixed(2)}/${req.cast.dy.toFixed(2)}` : "cast-default",
      req.night ? `${req.lit ? 2 : 1}.${Math.round((req.nightLift ?? 0) * 20)}` : 0,
      // Night colours are part of the bake. Without them in the key, two requests that differ only by
      // `colors` collided and the first sprite was reused with the wrong materials - which is why a
      // landmark with explicit night colors still rendered its daylight ones (One Vanderbilt review).
      req.colors
        ? Object.keys(req.colors)
            .sort()
            .map((k) => `${k}=${req.colors![k]}`)
            .join(",")
        : "",
      scale.map((s) => s.toFixed(2)).join("x"),
      req.maxPx ?? 0,
    ].join("|");
    const key = `${base}|${bucket}|${req.ppm.toFixed(3)}`;
    // Stand-in family: the same model, paint and lighting, ignoring what moves continuously with the
    // camera (pitch, stretch/scale, the livery stretch suffix, shadow cast) so a zoom or tilt can
    // show the previous bake for a frame or two instead of baking every car at once.
    const family = spriteFamilyKey(name, req, buckets);
    const hit = this.cache.get(key);
    if (hit) {
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit.result;
    }
    if (this.failed) return null;
    const model = this.library.get(name);
    if (!model) return null;
    // Hard cap on the count too: the time budget only sees the CPU side of a bake (the GPU work and the
    // read back are asynchronous), so a frame that met many new vessels could bake 130 at once (CI, Sydney
    // and Rotterdam rotate, 2026-12-12). Past it the closest sprite of any heading stands in, or nothing.
    if (isFullQuality()) {
      // High: never show a vehicle at another heading or a coarser raster than one zoom step. Past the
      // frame budget only the same heading baked one half-octave away stands in (a zoom step), for the
      // frame or two until its own bake; everything else is baked now.
      if (this.frameBakeMs >= FRAME_BAKE_BUDGET_MS || this.frameBakes >= FRAME_BAKE_MAX_COUNT) {
        const near = this.sameHeadingNeighbour(base, bucket, req.ppm);
        if (near) {
          this.standIns++;
          return near;
        }
      }
    } else if (this.frameBakes >= FRAME_BAKE_MAX_COUNT * 3) return this.closestVariant(family, base, bucket, buckets, req.ppm, true);
    else if (this.frameBakeMs >= FRAME_BAKE_BUDGET_MS || this.frameBakes >= FRAME_BAKE_MAX_COUNT) {
      const standIn = this.closestVariant(family, base, bucket, buckets, req.ppm);
      if (standIn) {
        this.standIns++;
        return standIn;
      }
      if (this.frameBakeMs >= FRAME_BAKE_HARD_MS) {
        // Past the hard budget any sprite of the same model and paint beats none: a null sends the caller
        // to its flat fallback, which bakes its own canvas per heading and view (traffic.ts SpriteCache) -
        // CI measured 359-525 canvases created in one rotate/pinch frame at Hamburg that way.
        return this.closestVariant(family, base, bucket, buckets, req.ppm, true);
      }
    }
    const t0 = now();
    const result = this.bake(model, req, (bucket / buckets) * Math.PI * 2, scale);
    this.frameBakeMs += now() - t0;
    this.frameBakes++;
    if (!result) return null;
    const px = result.sprite.width * result.sprite.height;
    this.baked++;
    this.report(`webgl=ok baked=${this.baked} last=${name} px=${result.sprite.width}`);
    this.tally(name, result.sprite.width);
    this.cache.set(key, { result, pixels: px, base, family, bucket, buckets, ppm: req.ppm });
    let set = this.variants.get(family);
    if (!set) this.variants.set(family, (set = new Set()));
    set.add(key);
    this.pixels += px;
    while (this.pixels > PIXEL_BUDGET && this.cache.size > 1) {
      const oldest = this.cache.keys().next().value as string;
      const entry = this.cache.get(oldest);
      if (entry) {
        this.pixels -= entry.pixels;
        const vs = this.variants.get(entry.family);
        vs?.delete(oldest);
        if (vs && vs.size === 0) this.variants.delete(entry.family);
      }
      this.cache.delete(oldest);
    }
    return result;
  }

  /** Start of a frame: the bake budget is per frame. */
  beginFrame(): void {
    this.frameBakeMs = 0;
    this.frameBakes = 0;
  }

  /**
   * The cached sprite closest to the request: same heading at the nearest resolution first (zooming),
   * then the nearest heading (turning). Its `radius` is in metres, so callers draw it at the right
   * size whatever resolution it was baked at.
   */
  /** A cached bake of exactly this model, paint, view and heading, one quantised resolution step away. */
  private sameHeadingNeighbour(base: string, bucket: number, ppm: number): SpriteResult | null {
    for (const k of [ppm / Math.SQRT2, ppm * Math.SQRT2]) {
      const hit = this.cache.get(`${base}|${bucket}|${k.toFixed(3)}`);
      if (hit) return hit.result;
    }
    return null;
  }

  private closestVariant(family: string, base: string, bucket: number, buckets: number, ppm: number, anyHeading = false): SpriteResult | null {
    const keys = this.variants.get(family);
    if (!keys) return null;
    let best: SpriteResult | null = null;
    let bestScore = Infinity;
    for (const k of keys) {
      const e = this.cache.get(k);
      if (!e) continue;
      const d = Math.abs(e.bucket - bucket);
      const turn = Math.min(d, buckets - d);
      // More than 15 degrees off would show a vehicle visibly facing the wrong way: bake instead.
      if (!anyHeading && turn * 360 > buckets * 15) continue;
      const score = turn * 100 + (e.base === base ? 0 : 10) + Math.abs(Math.log2(e.ppm / ppm));
      if (score < bestScore) {
        bestScore = score;
        best = e.result;
      }
    }
    return best;
  }

  /** WebGL contexts lost so far, and when the baker last tried to create one. */
  private contextLosses = 0;
  private lastInitMs = -Infinity;

  private init(): boolean {
    if (this.gl) return true;
    if (this.failed) return false;
    // A lost context used to be recreated on the very next bake, every frame. Creating a 2048 px WebGL
    // context is expensive (7.7 s of getContext during one zoom at Singapore Strait under software GL,
    // profiled 2026-12-12) and a device that lost it under memory pressure tends to lose it again. Retry
    // at most every 5 s, and after three losses keep the cached sprites and the flat fallback only.
    if (this.contextLosses > 0 && now() - this.lastInitMs < 5000) return false;
    if (this.contextLosses >= 3) {
      this.failed = true;
      return false;
    }
    this.lastInitMs = now();
    try {
      const size = MAX_SPRITE_PX * SUPERSAMPLE;
      const canvas: HTMLCanvasElement | OffscreenCanvas =
        typeof OffscreenCanvas !== "undefined"
          ? new OffscreenCanvas(size, size)
          : Object.assign(document.createElement("canvas"), { width: size, height: size });
      const gl = canvas.getContext("webgl", {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: true,
        preserveDrawingBuffer: true,
      }) as WebGLRenderingContext | null;
      if (!gl) throw new Error("no webgl");
      const compile = (type: number, src: string): WebGLShader => {
        const sh = gl.createShader(type);
        if (!sh) throw new Error("shader");
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? "compile");
        return sh;
      };
      const program = gl.createProgram();
      if (!program) throw new Error("program");
      gl.attachShader(program, compile(gl.VERTEX_SHADER, VS));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FS));
      gl.bindAttribLocation(program, 0, "aPos");
      gl.bindAttribLocation(program, 1, "aNrm");
      gl.bindAttribLocation(program, 2, "aSlot");
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "link");
      for (const u of ["uMin", "uSize", "uScale", "uRot", "uView", "uInvRadius", "uShadow", "uCast", "uNight", "uLit", "uLift", "uColors", "uKinds", "uPass", "uTailBounds", "uTailSlots", "uPattern", "uTailBase", "uTailAccent"]) {
        this.uniforms[u] = gl.getUniformLocation(program, u);
      }
      canvas.addEventListener("webglcontextlost", () => {
        this.contextLosses++;
        this.gl = null;
        this.program = null;
        this.buffers.clear();
      });
      this.gl = gl;
      this.glCanvas = canvas;
      this.program = program;
      return true;
    } catch (err) {
      console.warn("[LiveDiorama] 3D model sprites unavailable, using flat fallback:", err);
      this.failed = true;
      this.report(`webgl=failed ${String(err).slice(0, 300)}`);
      return false;
    }
  }

  private bake(
    model: LdmModel,
    req: SpriteRequest,
    angle: number,
    scale: readonly [number, number, number]
  ): SpriteResult | null {
    if (!this.init() || !this.gl || !this.glCanvas || !this.program) return null;
    const gl = this.gl;
    const radius = spriteRadius(model, scale, req.cast);
    let ppm = req.ppm;
    const cap = Math.min(MAX_SPRITE_PX * SUPERSAMPLE, Math.max(MAX_SPRITE_PX, req.maxPx ?? MAX_SPRITE_PX));
    if (radius * 2 * ppm > cap) ppm = cap / (radius * 2);
    const outPx = Math.max(8, Math.ceil(radius * 2 * ppm));
    // The GL canvas is MAX_SPRITE_PX * SUPERSAMPLE wide: a larger sprite is rendered 1:1.
    const glPx = outPx * Math.max(1, Math.min(SUPERSAMPLE, Math.floor((MAX_SPRITE_PX * SUPERSAMPLE) / outPx)));

    let buffer = this.buffers.get(model.name);
    if (!buffer) {
      const created = gl.createBuffer();
      if (!created) return null;
      buffer = created;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, model.vertices, gl.STATIC_DRAW);
      this.buffers.set(model.name, buffer);
    }

    gl.viewport(0, 0, glPx, glPx);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, glPx, glPx);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(this.attribs.pos);
    gl.vertexAttribPointer(this.attribs.pos, 3, gl.SHORT, false, LDM_STRIDE, 0);
    gl.enableVertexAttribArray(this.attribs.nrm);
    gl.vertexAttribPointer(this.attribs.nrm, 3, gl.BYTE, true, LDM_STRIDE, 6);
    gl.enableVertexAttribArray(this.attribs.slot);
    gl.vertexAttribPointer(this.attribs.slot, 1, gl.UNSIGNED_BYTE, false, LDM_STRIDE, 9);

    const u = this.uniforms;
    const size: [number, number, number] = [
      model.max[0] - model.min[0],
      model.max[1] - model.min[1],
      model.max[2] - model.min[2],
    ];
    gl.uniform3f(u.uMin, model.min[0], model.min[1], model.min[2]);
    gl.uniform3f(u.uSize, size[0], size[1], size[2]);
    gl.uniform3f(u.uScale, scale[0], scale[1], scale[2]);
    gl.uniform2f(u.uRot, Math.cos(angle), Math.sin(angle));
    gl.uniform2f(u.uView, req.pitch, req.lift);
    // The model's own cast shadow follows the scene sun: the old fixed (0.30, 0.22) pointed every
    // baked shadow south-east whatever the time, which the Busan reviews read as "shadows fall the
    // wrong way". Callers pass the sun offset already rotated into screen-ground axes.
    gl.uniform2f(u.uCast, req.cast?.dx ?? 0.3, req.cast?.dy ?? 0.22);
    gl.uniform1f(u.uInvRadius, 1 / radius);
    gl.uniform1f(u.uNight, req.night ? 1 : 0);
    gl.uniform1f(u.uLit, req.lit ? 1 : 0);
    gl.uniform1f(u.uLift, Math.max(0, Math.min(1, req.nightLift ?? 0)));
    const colors = new Float32Array(MAX_SLOTS * 3);
    const kinds = new Float32Array(MAX_SLOTS);
    model.slots.slice(0, MAX_SLOTS).forEach((slot, i) => {
      const rgb = hexToRgb(req.colors?.[slot.name] ?? slot.color);
      colors.set(rgb, i * 3);
      kinds[i] = slot.kind === "glass" ? 1 : slot.kind === "light" ? 2 : slot.kind === "dark" ? 3 : slot.kind === "clear" ? 4 : 0;
    });
    // Derive fin bounds from existing tail material slots, never enlarge/rebuild the airframe.
    const tailSlots = model.slots.map((slot, i) => slot.name === "tail" || slot.name === "tailAccent" ? i : -1).filter(i => i >= 0);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const view = new DataView(model.vertices.buffer, model.vertices.byteOffset, model.vertices.byteLength);
    for (let i = 0; i < model.vertexCount && req.tailPattern; i++) {
      const at = i * LDM_STRIDE;
      if (!tailSlots.includes(view.getUint8(at + 9))) continue;
      const x = model.min[0] + (view.getInt16(at, true) + 32767) / 65534 * size[0];
      const z = model.min[2] + (view.getInt16(at + 4, true) + 32767) / 65534 * size[2];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const hasFin = Number.isFinite(x0) && x1 > x0 && z1 > z0;
    gl.uniform4f(u.uTailBounds, hasFin ? x0 : 0, hasFin ? z0 : 0, hasFin ? x1 - x0 : 1, hasFin ? z1 - z0 : 1);
    gl.uniform2f(u.uTailSlots, tailSlots[0] ?? -1, tailSlots[1] ?? -1);
    gl.uniform1f(u.uPattern, hasFin ? req.tailPattern ?? 0 : 0);
    gl.uniform3fv(u.uTailBase, hexToRgb(req.colors?.tail ?? "#FFFFFF"));
    gl.uniform3fv(u.uTailAccent, hexToRgb(req.colors?.tailAccent ?? "#FFFFFF"));
    gl.uniform3fv(u.uColors, colors);
    gl.uniform1fv(u.uKinds, kinds);

    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    // Pass 1: cast shadow flattened onto the ground (no depth, flat color so overlaps do not darken).
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.uniform1f(u.uShadow, 1);
    gl.uniform1f(u.uPass, -1);
    if (req.shadow !== false) gl.drawArrays(gl.TRIANGLES, 0, model.vertexCount);
    // Pass 2: the opaque model.
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.uniform1f(u.uShadow, 0);
    gl.uniform1f(u.uPass, 0);
    gl.drawArrays(gl.TRIANGLES, 0, model.vertexCount);
    // Pass 3: translucent "clear" glazing over it, depth-tested but not written, so the sprite keeps
    // partial alpha where only glass covers the ground and the scene under the roof shows through.
    if (model.slots.some((slot) => slot.kind === "clear")) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.uniform1f(u.uPass, 1);
      gl.drawArrays(gl.TRIANGLES, 0, model.vertexCount);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    gl.disable(gl.SCISSOR_TEST);

    const out: Sprite =
      typeof OffscreenCanvas !== "undefined"
        ? new OffscreenCanvas(outPx, outPx)
        : Object.assign(document.createElement("canvas"), { width: outPx, height: outPx });
    const ctx = out.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    // WebGL's origin is bottom-left: the rendered square sits at the bottom of the GL canvas.
    const src = this.glCanvas as CanvasImageSource;
    ctx.drawImage(src, 0, this.glCanvas.height - glPx, glPx, glPx, 0, 0, outPx, outPx);
    return { sprite: out, radius };
  }
}

/** One sprite cache shared by every renderer of the page. */
let shared: ModelSprites | null = null;
export function sharedModelSprites(): ModelSprites {
  shared ??= new ModelSprites();
  return shared;
}
