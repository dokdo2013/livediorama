import { describe, expect, it } from "vitest";
import { DioramaCamera } from "../src/core/camera";
import {
  DoubleTapDetector,
  interpretOrbitDrag,
  interpretWheelGesture,
  PanVelocityTracker,
  tapTolerancePx,
  TwoFingerGestureTracker,
} from "../src/core/gestures";
import {
  applyCustomOption,
  createSettingsForPreset,
  detectAutoTier,
  resolveRenderConfig,
} from "../src/core/render-settings";
import { LocalProjection } from "../src/core/projection";
import { planStaticLayer } from "../src/renderer/diorama/static-cache";
import { WorldAtlasRenderer } from "../src/renderer/world-atlas";
import { BUSAN_NORTH_PORT_SCENE } from "../src/scenes/registry";

function makeCamera(w = 1280, h = 720): DioramaCamera {
  const proj = new LocalProjection(BUSAN_NORTH_PORT_SCENE.bbox);
  const cam = new DioramaCamera(proj.worldBounds);
  cam.setViewport(w, h);
  cam.setView({ headingDeg: 0, tiltDeg: 45 });
  cam.fitDefault(0, 0);
  return cam;
}

describe("Overhauled Gesture Engine (Direction, Deadzones & Anchor Lock)", () => {
  it("rotates clockwise 1:1 with clockwise two-finger twist (never inverted)", () => {
    const cam = makeCamera();
    const northWorld = cam.screenToWorld(640, 200); // top of screen before twist

    // Two fingers horizontal around viewport center, twisted 20 deg clockwise in screen space (Y down)
    const tracker = new TwoFingerGestureTracker({ x: 540, y: 360 }, { x: 740, y: 360 }, 0, true);
    const rad = (20 * Math.PI) / 180;
    const step = tracker.update(
      { x: 640 - 100 * Math.cos(rad), y: 360 - 100 * Math.sin(rad) },
      { x: 640 + 100 * Math.cos(rad), y: 360 + 100 * Math.sin(rad) }
    );
    expect(step.kind).toBe("transform");
    if (step.kind === "transform") {
      expect(step.rotationActive).toBe(true);
      // Decreasing headingDeg increases camera.rotation, rotating screen clockwise
      expect(step.deltaHeadingDeg).toBeCloseTo(-20, 4);
      cam.transformAtScreen({
        prevX: step.prevX,
        prevY: step.prevY,
        nextX: step.nextX,
        nextY: step.nextY,
        scaleFactor: step.scaleFactor,
        deltaHeadingDeg: step.deltaHeadingDeg,
      });
      const after = cam.worldToScreen(northWorld.wx, northWorld.wy);
      // Top point must move RIGHT when twisted clockwise
      expect(after.sx).toBeGreaterThan(640);
    }
  });

  it("ignores accidental micro-twist below deadzone while pinching", () => {
    const tracker = new TwoFingerGestureTracker({ x: 540, y: 360 }, { x: 740, y: 360 }, 0, true);
    // Spread fingers (pinch out 25%) with slight 3 deg involuntary twist
    const rad = (3 * Math.PI) / 180;
    const step = tracker.update(
      { x: 640 - 125 * Math.cos(rad), y: 360 - 125 * Math.sin(rad) },
      { x: 640 + 125 * Math.cos(rad), y: 360 + 125 * Math.sin(rad) }
    );
    expect(step.kind).toBe("transform");
    if (step.kind === "transform") {
      expect(step.scaleFactor).toBeCloseTo(1.25, 3);
      expect(step.deltaHeadingDeg).toBe(0);
      expect(step.rotationActive).toBe(false);
    }
  });

  it("locks parallel two-finger vertical drag into tilt mode with natural direction", () => {
    const tracker = new TwoFingerGestureTracker({ x: 560, y: 400 }, { x: 720, y: 400 }, 0, true);
    // Slide both fingers UP by 24px -> must increase 3D oblique tilt (positive deltaTiltDeg)
    const upStep = tracker.update({ x: 560, y: 376 }, { x: 720, y: 376 });
    expect(tracker.mode).toBe("tilt");
    expect(upStep.kind).toBe("tilt");
    if (upStep.kind === "tilt") {
      expect(upStep.deltaTiltDeg).toBeGreaterThan(0);
    }

    // Slide both fingers DOWN by 20px -> must flatten toward top-down (negative deltaTiltDeg)
    const downStep = tracker.update({ x: 560, y: 396 }, { x: 720, y: 396 });
    expect(downStep.kind).toBe("tilt");
    if (downStep.kind === "tilt") {
      expect(downStep.deltaTiltDeg).toBeLessThan(0);
    }
  });

  it("detects quick two-finger tap for zoom-out without false positives on drags", () => {
    const quick = new TwoFingerGestureTracker({ x: 200, y: 300 }, { x: 320, y: 300 }, 1000, true);
    quick.update({ x: 202, y: 301 }, { x: 321, y: 302 });
    expect(quick.isQuickTap(1150)).toBe(true);
    expect(quick.isQuickTap(1400)).toBe(false);

    const dragged = new TwoFingerGestureTracker({ x: 200, y: 300 }, { x: 320, y: 300 }, 1000, true);
    dragged.update({ x: 250, y: 300 }, { x: 370, y: 300 });
    expect(dragged.isQuickTap(1120)).toBe(false);
  });

  it("orients desktop right/shift-drag naturally (up tilts more 3D, right turns clockwise)", () => {
    const rightUp = interpretOrbitDrag(40, -30);
    expect(rightUp.deltaHeadingDeg).toBeLessThan(0);
    expect(rightUp.deltaTiltDeg).toBeGreaterThan(0);

    const leftDown = interpretOrbitDrag(-40, 30);
    expect(leftDown.deltaHeadingDeg).toBeGreaterThan(0);
    expect(leftDown.deltaTiltDeg).toBeLessThan(0);
  });

  it("keeps ground anchor locked under fingers during simultaneous pan + pinch + twist", () => {
    const cam = makeCamera();
    const prevMid = { x: 420, y: 290 };
    const nextMid = { x: 510, y: 340 };
    const worldUnderFingers = cam.screenToWorld(prevMid.x, prevMid.y);

    cam.transformAtScreen({
      prevX: prevMid.x,
      prevY: prevMid.y,
      nextX: nextMid.x,
      nextY: nextMid.y,
      scaleFactor: 1.35,
      deltaHeadingDeg: -18,
    });

    const projected = cam.worldToScreen(worldUnderFingers.wx, worldUnderFingers.wy);
    expect(projected.sx).toBeCloseTo(nextMid.x, 3);
    expect(projected.sy).toBeCloseTo(nextMid.y, 3);
  });

  it("keeps cursor anchor drift-free across rapid consecutive wheel zoom ticks", () => {
    const cam = makeCamera();
    const cursor = { x: 920, y: 240 };
    const worldBefore = cam.screenToWorld(cursor.x, cursor.y);

    // 10 rapid wheel events before camera easing settles
    for (let i = 0; i < 10; i++) {
      cam.zoomAtScreen(1.08, cursor.x, cursor.y);
      cam.update(0.016, false);
    }
    cam.update(0.1, true); // settle

    const after = cam.worldToScreen(worldBefore.wx, worldBefore.wy);
    expect(after.sx).toBeCloseTo(cursor.x, 2);
    expect(after.sy).toBeCloseTo(cursor.y, 2);
  });

  it("handles wheel & trackpad events proportionally and ignores horizontal-only swipes", () => {
    // Pure horizontal trackpad swipe must NOT accidentally zoom out
    expect(
      interpretWheelGesture(
        { deltaX: 45, deltaY: 0, deltaMode: 0, ctrlKey: false, shiftKey: false, altKey: false },
        true
      )
    ).toEqual({ kind: "noop" });

    // Gentle trackpad tick produces smooth small zoom, not a 15% jump
    const gentle = interpretWheelGesture(
      { deltaX: 0, deltaY: -3, deltaMode: 0, ctrlKey: false, shiftKey: false, altKey: false },
      true
    );
    expect(gentle.kind).toBe("zoom");
    if (gentle.kind === "zoom") {
      expect(gentle.factor).toBeGreaterThan(1);
      expect(gentle.factor).toBeLessThan(1.02);
    }

    // Trackpad pinch (ctrlKey) zooms in on negative deltaY and out on positive
    const pinchIn = interpretWheelGesture(
      { deltaX: 0, deltaY: -10, deltaMode: 0, ctrlKey: true, shiftKey: false, altKey: false },
      true
    );
    expect(pinchIn.kind).toBe("zoom");
    if (pinchIn.kind === "zoom") expect(pinchIn.factor).toBeGreaterThan(1.08);

    const pinchOut = interpretWheelGesture(
      { deltaX: 0, deltaY: 10, deltaMode: 0, ctrlKey: true, shiftKey: false, altKey: false },
      true
    );
    expect(pinchOut.kind).toBe("zoom");
    if (pinchOut.kind === "zoom") expect(pinchOut.factor).toBeLessThan(0.92);

    // Shift + wheel rotates in 3D diorama, ignored/zooms in 2D world atlas
    const rot = interpretWheelGesture(
      { deltaX: 0, deltaY: -40, deltaMode: 0, ctrlKey: false, shiftKey: true, altKey: false },
      true
    );
    expect(rot.kind).toBe("rotate");
  });

  it("supports WorldAtlas direct 2-finger pinch+pan and drift-free wheel zoom", () => {
    const atlas = new WorldAtlasRenderer();
    atlas.setViewport(390, 844);
    atlas.resetView();

    const anchor = atlas.screenToLonLat(150, 400);
    atlas.transformAtScreen({
      prevX: 150,
      prevY: 400,
      nextX: 220,
      nextY: 360,
      scaleFactor: 1.5,
    });
    const after = atlas.lonLatToScreen(anchor.lon, anchor.lat);
    expect(after.sx).toBeCloseTo(220, 2);
    expect(after.sy).toBeCloseTo(360, 2);

    // Rapid wheel zoom keeps lon/lat under cursor
    const cAnchor = atlas.screenToLonLat(280, 250);
    for (let i = 0; i < 6; i++) {
      atlas.zoomAtScreen(1.12, 280, 250);
      atlas.update(0.016);
    }
    for (let i = 0; i < 40; i++) atlas.update(0.05);
    const cAfter = atlas.lonLatToScreen(cAnchor.lon, cAnchor.lat);
    expect(cAfter.sx).toBeCloseTo(280, 1);
    expect(cAfter.sy).toBeCloseTo(250, 1);
  });

  it("applies kinetic pan inertia on flick and cancels cleanly on stopInertia", () => {
    const tracker = new PanVelocityTracker();
    tracker.push(20, -10, 100);
    tracker.push(25, -12, 116);
    const vel = tracker.computeVelocity(124);
    expect(vel.vx).toBeGreaterThan(500);
    expect(vel.vy).toBeLessThan(-200);

    const cam = makeCamera();
    const x0 = cam.x;
    cam.setPanVelocity(vel.vx, vel.vy);
    expect(cam.isSettled()).toBe(false);
    cam.update(0.05, false);
    expect(cam.x).not.toBeCloseTo(x0, 2);

    cam.stopInertia();
    const xStopped = cam.x;
    cam.update(0.05, false);
    expect(cam.x).toBeCloseTo(xStopped, 6);
  });

  it("detects touch double-taps and gives touch wider tap tolerance than mouse", () => {
    expect(tapTolerancePx("touch")).toBeGreaterThan(tapTolerancePx("mouse"));
    const dt = new DoubleTapDetector();
    expect(dt.recordTap(120, 200, 1000)).toBe(false);
    expect(dt.recordTap(128, 205, 1180)).toBe(true);
    // Third tap starts fresh
    expect(dt.recordTap(128, 205, 1250)).toBe(false);
  });

  it("frames portrait mobile screens without over-zooming horizontally", () => {
    const landscape = makeCamera(1280, 720);
    const portrait = makeCamera(390, 844);
    // Portrait phone shouldn't zoom in tighter than a wide desktop monitor just because height is 844px
    expect(portrait.zoom).toBeLessThan(landscape.zoom * 1.15);
  });
});

describe("StaticLayerCache Smooth Angle Preview & Performance Throttling", () => {
  it("reuses baked bitmap during active rotation/tilt and re-bakes once settled", () => {
    const cam = makeCamera();
    const baked = {
      x: cam.x,
      y: cam.y,
      zoom: cam.zoom,
      viewportW: cam.viewportW,
      viewportH: cam.viewportH,
      margin: 224,
      headingDeg: cam.headingDeg,
      tiltDeg: cam.tiltDeg,
      pitch: cam.pitch,
    };
    cam.rotateAndTiltDirect(-5, 2);

    expect(
      planStaticLayer(baked, cam, {
        settled: false,
        sinceBakeMs: 40,
        keyChanged: false,
        minRebakeIntervalMs: 160,
        interacting: true,
      })
    ).toBe("reuse");

    expect(
      planStaticLayer(baked, cam, {
        settled: true,
        sinceBakeMs: 40,
        keyChanged: false,
        minRebakeIntervalMs: 160,
        interacting: false,
      })
    ).toBe("bake");
  });
});

describe("Rendering Performance & Quality Settings", () => {
  it("auto-selects appropriate tier across low-spec, mobile, tablet, and desktop", () => {
    expect(
      detectAutoTier({ viewportW: 1920, viewportH: 1080, devicePixelRatio: 2, hardwareConcurrency: 8 })
    ).toBe("high");
    expect(
      detectAutoTier({ viewportW: 768, viewportH: 1024, devicePixelRatio: 2, hardwareConcurrency: 6, coarsePointer: true })
    ).toBe("medium");
    expect(
      detectAutoTier({ viewportW: 390, viewportH: 844, devicePixelRatio: 3, hardwareConcurrency: 6, coarsePointer: true })
    ).toBe("medium");
    expect(
      detectAutoTier({ viewportW: 1280, viewportH: 800, devicePixelRatio: 2, hardwareConcurrency: 2 })
    ).toBe("low");
    expect(
      detectAutoTier({ viewportW: 1920, viewportH: 1080, devicePixelRatio: 2, reducedMotion: true })
    ).toBe("low");
  });

  it("resolves DPR cap, FPS limit, shadows, traffic scale, ambient FX, and cache margins per preset", () => {
    const retina = { viewportW: 1440, viewportH: 900, devicePixelRatio: 3, hardwareConcurrency: 8 };

    const low = resolveRenderConfig(createSettingsForPreset("low", retina), retina);
    expect(low.effectiveDpr).toBe(1);
    expect(low.fpsLimit).toBe(30);
    expect(low.shadows).toBe(false);
    expect(low.trafficScale).toBe(0);
    expect(low.ambientEffects).toBe(false);
    expect(low.staticCacheMarginPx).toBe(112);

    const med = resolveRenderConfig(createSettingsForPreset("medium", retina), retina);
    expect(med.effectiveDpr).toBe(1.5);
    expect(med.fpsLimit).toBe(60);
    expect(med.shadows).toBe(true);
    expect(med.trafficScale).toBeCloseTo(0.45, 2);
    expect(med.staticCacheMarginPx).toBe(168);

    const high = resolveRenderConfig(createSettingsForPreset("high", retina), retina);
    expect(high.effectiveDpr).toBe(2);
    expect(high.trafficScale).toBe(1);
    expect(high.staticCacheMarginPx).toBe(224);
  });

  it("tracks custom overrides cleanly while keeping showFps independent", () => {
    const caps = { viewportW: 1440, viewportH: 900, devicePixelRatio: 2, hardwareConcurrency: 8 };
    const start = createSettingsForPreset("high", caps, false);

    const withFps = applyCustomOption(start, { showFps: true });
    expect(withFps.preset).toBe("high");
    expect(withFps.showFps).toBe(true);

    const custom = applyCustomOption(withFps, { shadows: false });
    expect(custom.preset).toBe("custom");
    expect(custom.shadows).toBe(false);

    const restored = applyCustomOption(custom, { shadows: true });
    expect(restored.preset).toBe("high");
  });
});
