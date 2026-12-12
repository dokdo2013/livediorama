// Interaction benchmark for CI runners (no GPU, software raster). Never run on the operator Mac (2026-12-12).
//
// GitHub-hosted runners rasterise with SwiftShader on 2-4 CPUs, so absolute frame times are much worse than a
// real device and not comparable to one. What IS comparable between two builds on the same runner:
//   - static-layer bakes per action (a 2D clearRect on a large OffscreenCanvas = one bake),
//   - canvases created per action (each model sprite bake allocates one),
//   - JS time spent inside requestAnimationFrame callbacks (main-thread work per frame),
//   - long tasks, and frame intervals as a secondary signal.
// Input is dispatched inside the page (synthetic wheel / pointer / key events with a wall-clock deadline), so a
// slow frame cannot stall the driver the way awaiting CDP Input acks did (the first CI run timed out at 60 min).
//
// Usage: node bench-ci.mjs <host> <scene,scene,...> <desktop|mobile> <out.json>
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const [host, sceneArg, mode = "desktop", outFile = ""] = process.argv.slice(2);
const scenes = sceneArg.split(",").filter(Boolean);
const mobile = mode === "mobile";
const W = mobile ? 390 : 1280, H = mobile ? 844 : 800, DPR = mobile ? 2 : 1;
const CHROME = process.env.CHROME_BIN || "/usr/bin/google-chrome";
const port = 9100 + Math.floor(Math.random() * 600);
const proc = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(path.join(os.tmpdir(), "ldb-"))}`,
  `--window-size=${W},${H}`, "--no-first-run", "--no-sandbox", "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
  "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let page;
for (let i = 0; i < 100 && !page; i++) { try { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page"); } catch {} if (!page) await sleep(200); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pend = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (x, timeoutMs = 120000) => {
  const r = await Promise.race([send("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }), sleep(timeoutMs).then(() => null)]);
  return r?.result?.result?.value;
};

const INJECT = `(() => {
  const S = window.__b = { ft: [], js: [], lt: [], bakes: 0, canvases: 0 };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { const t0 = performance.now(); try { cb(t); } finally { S.js.push([t0, performance.now() - t0]); } });
  (function loop(t) { S.ft.push(t); raf(loop); })(0);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) S.lt.push([e.startTime, e.duration]); }).observe({ type: "longtask" }); } catch {}
  const OC = window.OffscreenCanvas;
  if (OC) { window.OffscreenCanvas = function (w, h) { S.canvases++; return new OC(w, h); }; window.OffscreenCanvas.prototype = OC.prototype; }
  const ce = Document.prototype.createElement;
  Document.prototype.createElement = function (n, ...a) { if (String(n).toLowerCase() === "canvas") S.canvases++; return ce.call(this, n, ...a); };
  for (const P of [window.OffscreenCanvasRenderingContext2D?.prototype, CanvasRenderingContext2D.prototype].filter(Boolean)) {
    const cr = P.clearRect;
    P.clearRect = function (x, y, w, h) { if (w * h > 1.2e6 && this.canvas && this.canvas !== document.querySelector("canvas")) S.bakes++; return cr.call(this, x, y, w, h); };
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const C = () => document.querySelector("canvas");
  const at = () => { const r = C().getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 + ${mobile ? 60 : 0} }; };
  const pe = (type, id, x, y, o = {}) => C().dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: o.touch ? "touch" : "mouse", clientX: x, clientY: y, button: o.button ?? 0, buttons: type === "pointerup" ? 0 : (o.button === 2 ? 2 : 1), bubbles: true, cancelable: true, isPrimary: id === 1 }));
  // Every helper stops at its deadline even if frames are slow, so an action never runs longer than its budget.
  const steps = async (n, gap, fn, budget) => { const end = performance.now() + budget; for (let i = 1; i <= n && performance.now() < end; i++) { fn(i / n); await wait(gap); } };
  const wheel = (dy, n, gap, ctrl) => steps(n, gap, () => { const p = at(); C().dispatchEvent(new WheelEvent("wheel", { deltaY: dy, clientX: p.x, clientY: p.y, ctrlKey: !!ctrl, bubbles: true, cancelable: true })); }, n * gap * 3 + 500);
  const drag = async (dx0, dy0, dx1, dy1, ms, o = {}) => { const p = at(); pe("pointerdown", 1, p.x + dx0, p.y + dy0, o); await steps(Math.max(2, ms / 16 | 0), 16, (t) => pe("pointermove", 1, p.x + dx0 + (dx1 - dx0) * t, p.y + dy0 + (dy1 - dy0) * t, o), ms * 3 + 500); pe("pointerup", 1, p.x + dx1, p.y + dy1, o); };
  const two = async (f, ms) => { const p = at(); const [a, b] = f(0); pe("pointerdown", 1, p.x + a[0], p.y + a[1], { touch: 1 }); pe("pointerdown", 2, p.x + b[0], p.y + b[1], { touch: 1 });
    await steps(Math.max(2, ms / 16 | 0), 16, (t) => { const [a, b] = f(t); pe("pointermove", 1, p.x + a[0], p.y + a[1], { touch: 1 }); pe("pointermove", 2, p.x + b[0], p.y + b[1], { touch: 1 }); }, ms * 3 + 500);
    const [a2, b2] = f(1); pe("pointerup", 1, p.x + a2[0], p.y + a2[1], { touch: 1 }); pe("pointerup", 2, p.x + b2[0], p.y + b2[1], { touch: 1 }); };
  const pinch = (s, ms) => two((t) => { const d = 60 * (1 + (s - 1) * t); return [[-d, 0], [d, 0]]; }, ms);
  const twist = (deg, ms) => two((t) => { const a = deg * Math.PI / 180 * t; return [[70 * Math.cos(a), 70 * Math.sin(a)], [-70 * Math.cos(a), -70 * Math.sin(a)]]; }, ms);
  const key = async (k, ms) => { const end = performance.now() + ms; while (performance.now() < end) { window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); await wait(50); } };
  S.actions = {
    desktop: {
      "idle": () => wait(2500),
      "wheel-zoom-in": () => wheel(-120, 24, 40),
      "after-zoom-in": () => wait(1500),
      "wheel-zoom-out": () => wheel(120, 36, 40),
      "after-zoom-out": () => wait(1500),
      "trackpad-pinch": async () => { await wheel(-8, 40, 16, true); await wheel(8, 40, 16, true); },
      "pan-drag": async () => { await drag(-250, 0, 250, 120, 1200); await wait(200); await drag(250, 120, -200, -100, 1200); },
      "pan-inertia": async () => { await drag(0, 0, 400, 0, 150); await wait(1500); },
      "rotate-rightdrag": () => drag(-200, 0, 200, 0, 1500, { button: 2 }),
      "tilt-rightdrag": async () => { await drag(0, 100, 0, -100, 900, { button: 2 }); await drag(0, -100, 0, 100, 900, { button: 2 }); },
      "rotate-keys": async () => { await key("e", 900); await key("q", 900); },
      "after-rotate": () => wait(1500),
      "hover-sweep": () => steps(60, 16, (t) => C().dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "mouse", clientX: 200 + t * 1000, clientY: 200 + (t * 600 % 400), bubbles: true })), 3000),
      "zoom-in-deep": async () => { await wheel(-120, 40, 30); await wait(300); await drag(-200, 0, 200, 0, 800); },
      "zoomed-idle": () => wait(2000),
      "zoom-out-full": () => wheel(120, 60, 25),
    },
    mobile: {
      "idle": () => wait(2500),
      "pinch-in": () => pinch(2.2, 900),
      "after-pinch-in": () => wait(1500),
      "pinch-out": () => pinch(0.45, 900),
      "after-pinch-out": () => wait(1500),
      "touch-pan": async () => { await drag(0, 0, 200, 150, 800, { touch: 1 }); await drag(0, 0, -250, -100, 800, { touch: 1 }); },
      "fling": async () => { await drag(0, 0, 250, 0, 120, { touch: 1 }); await wait(1500); },
      "twist": () => twist(60, 900),
      "after-twist": () => wait(1500),
      "pinch-in-deep": async () => { await pinch(2.5, 700); await pinch(2.5, 700); await drag(0, 0, 150, 100, 600, { touch: 1 }); },
      "pinch-out-full": async () => { await pinch(0.4, 700); await pinch(0.4, 700); },
    },
  };
  S.run = async (mode, name) => {
    const t0 = performance.now(); const b0 = S.bakes, c0 = S.canvases;
    await S.actions[mode][name]();
    await wait(150);
    const t1 = performance.now();
    const f = S.ft.filter((t) => t >= t0 && t <= t1); const d = []; for (let i = 1; i < f.length; i++) d.push(f[i] - f[i - 1]); d.sort((a, b) => a - b);
    const js = S.js.filter(([t]) => t >= t0 && t <= t1).map(([, v]) => v).sort((a, b) => a - b);
    const lt = S.lt.filter(([t]) => t >= t0 && t <= t1);
    const q = (a, p) => a.length ? +a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1) : null;
    S.ft = S.ft.slice(-50); S.js = S.js.slice(-50);
    return { ms: Math.round(t1 - t0), frames: f.length, p95: q(d, .95), max: q(d, 1), jsP95: q(js, .95), jsMax: q(js, 1), jsSum: Math.round(js.reduce((a, b) => a + b, 0)),
      longMs: Math.round(lt.reduce((a, [, v]) => a + v, 0)), bakes: S.bakes - b0, canvases: S.canvases - c0 };
  };
})();`;

await send("Page.enable");
await send("Page.addScriptToEvaluateOnNewDocument", { source: INJECT });
await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: DPR, mobile });
if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });

const results = {};
for (const sc of scenes) {
  const url = sc === "world" ? `${host}/?view=world` : `${host}/?scene=${sc}`;
  await send("Page.navigate", { url });
  await sleep(Number(process.env.SETTLE || 12000));
  // A scene whose first bake stalls software raster for tens of seconds used to time out here and leave an empty
  // result (Panama, Hamburg, Yangshan in the first runs); wait for the page to answer instead.
  const names = (await ev(`Object.keys(window.__b.actions[${JSON.stringify(mode)}])`, 120000)) || [];
  const r = { actions: {} };
  for (const n of names) r.actions[n] = (await ev(`window.__b.run(${JSON.stringify(mode)}, ${JSON.stringify(n)})`, 90000)) ?? { timeout: true };
  results[sc] = r;
  console.error(sc, JSON.stringify(Object.fromEntries(Object.entries(r.actions).map(([k, v]) => [k, v.bakes + "b/" + v.canvases + "c/" + v.jsMax + "js"]))));
  if (outFile) writeFileSync(outFile, JSON.stringify({ host, mode, results }, null, 1));
}
if (outFile) writeFileSync(outFile, JSON.stringify({ host, mode, results }, null, 1));
ws.close(); proc.kill("SIGKILL"); process.exit(0);
