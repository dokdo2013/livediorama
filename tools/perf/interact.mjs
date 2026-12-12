// Interaction benchmark (runs in CI: .github/workflows/perf-bench.yml, never on the operator Mac).
// Interaction benchmark: drives real input through CDP and records every frame during each action.
// Usage: node interact.mjs <host> <scene,scene,...> [desktop|mobile] [out.json]
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME_BIN || "/usr/bin/google-chrome";
const host = process.argv[2] || "https://diorama24.live";
const scenes = (process.argv[3] || "busan-north-port").split(",");
const mode = process.argv[4] || "desktop";
const outFile = process.argv[5] || "";
const mobile = mode === "mobile";
const W = mobile ? 390 : 1440, H = mobile ? 844 : 900;
const port = 9100 + Math.floor(Math.random() * 600);
const proc = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(path.join(os.tmpdir(), "ldprof-"))}`,
  `--window-size=${W},${H}`, "--no-first-run", "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
  ...(process.env.CHROME_FLAGS || "--use-angle=swiftshader --enable-unsafe-swiftshader --no-sandbox").split(" ").filter(Boolean), "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let page;
for (let i = 0; i < 60; i++) { try { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page"); if (page) break; } catch {} await sleep(200); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pend = new Map();
ws.addEventListener("message", (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;

await send("Page.enable");
await send("Page.addScriptToEvaluateOnNewDocument", { source: (process.env.PATCH || "") + `
  window.__ft=[]; window.__lt=[];
  (function loop(t){ window.__ft.push(t); requestAnimationFrame(loop); })(performance.now());
  try { new PerformanceObserver(l=>{for(const e of l.getEntries()) window.__lt.push([e.startTime,e.duration])}).observe({type:'longtask'}); } catch(e){}
` });
if (mobile) {
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 3, mobile: true });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.CPU || 4) });
} else {
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: Number(process.env.DPR || 2), mobile: false });
}

const cx = W / 2, cy = H / 2 + (mobile ? 60 : 0);
const mouse = (type, x, y, extra = {}) => send("Input.dispatchMouseEvent", { type, x, y, ...extra });
const wheel = (dy, x = cx, y = cy, mods = 0) => send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: dy, modifiers: mods });
async function drag(x0, y0, x1, y1, ms, button = "left", mods = 0) {
  const btn = button === "left" ? 1 : 2;
  await mouse("mouseMoved", x0, y0, { modifiers: mods });
  await mouse("mousePressed", x0, y0, { button, buttons: btn, clickCount: 1, modifiers: mods });
  const n = Math.max(2, Math.round(ms / 16));
  for (let i = 1; i <= n; i++) { await mouse("mouseMoved", x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, { button, buttons: btn, modifiers: mods }); await sleep(16); }
  await mouse("mouseReleased", x1, y1, { button, buttons: 0, clickCount: 1, modifiers: mods });
}
async function touchPinch(scale, ms) {
  const n = Math.max(2, Math.round(ms / 16)); const d0 = 60;
  const pts = (d) => [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }];
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(d0) });
  for (let i = 1; i <= n; i++) { await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(d0 * (1 + (scale - 1) * i / n)) }); await sleep(16); }
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
async function touchPan(dx, dy, ms) {
  const n = Math.max(2, Math.round(ms / 16));
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: cx, y: cy, id: 1 }] });
  for (let i = 1; i <= n; i++) { await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: cx + dx * i / n, y: cy + dy * i / n, id: 1 }] }); await sleep(16); }
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
async function touchTwist(deg, ms) {
  const n = Math.max(2, Math.round(ms / 16)); const r = 70;
  const pts = (a) => [{ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), id: 1 }, { x: cx - r * Math.cos(a), y: cy - r * Math.sin(a), id: 2 }];
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(0) });
  for (let i = 1; i <= n; i++) { await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts((deg * Math.PI / 180) * i / n) }); await sleep(16); }
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
async function wheelBurst(count, dy, gapMs) { for (let i = 0; i < count; i++) { await wheel(dy); await sleep(gapMs); } }
async function key(k, holdMs) {
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: k, text: k, code: "Key" + k.toUpperCase() });
  await sleep(holdMs);
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: "Key" + k.toUpperCase() });
}

function stats(ft, lt, t0, t1) {
  const f = ft.filter((t) => t >= t0 && t <= t1);
  const d = []; for (let i = 1; i < f.length; i++) d.push(f[i] - f[i - 1]);
  if (!d.length) return { frames: 0 };
  const s = [...d].sort((a, b) => a - b);
  const span = (t1 - t0) / 1000;
  const longT = lt.filter(([st]) => st >= t0 && st <= t1);
  return {
    fps: +(f.length / span).toFixed(1),
    p50: +s[Math.floor(s.length * .5)].toFixed(1), p95: +s[Math.floor(s.length * .95)].toFixed(1), max: +s[s.length - 1].toFixed(1),
    jank50: d.filter((x) => x > 50).length, jank100: d.filter((x) => x > 100).length,
    longTasks: longT.length, longMs: Math.round(longT.reduce((a, [, du]) => a + du, 0)),
  };
}

const desktopActions = [
  ["idle", async () => sleep(3000)],
  ["wheel-zoom-in", async () => wheelBurst(24, -120, 40)],
  ["after-zoom-in", async () => sleep(1500)],
  ["wheel-zoom-out", async () => wheelBurst(36, 120, 40)],
  ["after-zoom-out", async () => sleep(1500)],
  ["trackpad-pinch", async () => { for (let i = 0; i < 40; i++) { await wheel(-8, cx, cy, 2 /*ctrl*/); await sleep(16); } for (let i = 0; i < 40; i++) { await wheel(8, cx, cy, 2); await sleep(16); } }],
  ["pan-drag", async () => { await drag(cx - 250, cy, cx + 250, cy + 120, 1200); await sleep(200); await drag(cx + 250, cy + 120, cx - 200, cy - 100, 1200); }],
  ["pan-inertia", async () => { await drag(cx, cy, cx + 400, cy, 150); await sleep(1500); }],
  ["rotate-rightdrag", async () => drag(cx - 200, cy, cx + 200, cy, 1500, "right")],
  ["tilt-rightdrag", async () => { await drag(cx, cy + 100, cx, cy - 100, 900, "right"); await drag(cx, cy - 100, cx, cy + 100, 900, "right"); }],
  ["rotate-keys", async () => { await key("e", 900); await key("q", 900); }],
  ["after-rotate", async () => sleep(1500)],
  ["hover-sweep", async () => { for (let i = 0; i <= 60; i++) { await mouse("mouseMoved", 200 + i * 17, 200 + (i % 10) * 40); await sleep(16); } }],
  ["click-center", async () => { await mouse("mousePressed", cx, cy, { button: "left", buttons: 1, clickCount: 1 }); await mouse("mouseReleased", cx, cy, { button: "left", clickCount: 1 }); await sleep(800); }],
  ["zoom-in-deep", async () => { await wheelBurst(40, -120, 30); await sleep(300); await drag(cx - 200, cy, cx + 200, cy, 800); }],
  ["zoomed-idle", async () => sleep(2000)],
  ["zoom-out-full", async () => wheelBurst(60, 120, 25)],
  ["resize", async () => { await send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 760, deviceScaleFactor: Number(process.env.DPR || 2), mobile: false }); await sleep(800); await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: Number(process.env.DPR || 2), mobile: false }); await sleep(800); }],
];
const mobileActions = [
  ["idle", async () => sleep(3000)],
  ["pinch-in", async () => touchPinch(2.2, 900)],
  ["after-pinch-in", async () => sleep(1500)],
  ["pinch-out", async () => touchPinch(0.45, 900)],
  ["after-pinch-out", async () => sleep(1500)],
  ["touch-pan", async () => { await touchPan(200, 150, 800); await touchPan(-250, -100, 800); }],
  ["fling", async () => { await touchPan(250, 0, 120); await sleep(1500); }],
  ["twist", async () => touchTwist(60, 900)],
  ["after-twist", async () => sleep(1500)],
  ["pinch-in-deep", async () => { await touchPinch(2.5, 700); await touchPinch(2.5, 700); await touchPan(150, 100, 600); }],
  ["pinch-out-full", async () => { await touchPinch(0.4, 700); await touchPinch(0.4, 700); }],
];

const results = {};
for (const sc of scenes) {
  const url = sc === "world" ? `${host}/?view=world` : `${host}/?scene=${sc}`;
  const tNav = Date.now();
  await send("Page.navigate", { url });
  await sleep(Number(process.env.SETTLE || 9000));
  const r = { loadWaitS: (Date.now() - tNav) / 1000, actions: {} };
  for (const [name, fn] of (mobile ? mobileActions : desktopActions).filter(([n]) => !process.env.ONLY || process.env.ONLY.split(",").includes(n))) {
    const t0 = await ev("performance.now()");
    await fn();
    await sleep(120);
    const t1 = await ev("performance.now()");
    const data = await ev("({ft: window.__ft.slice(-4000), lt: window.__lt.slice(-500)})");
    r.actions[name] = stats(data.ft, data.lt, t0, t1);
  }
  results[sc] = r;
  const worst = Object.entries(r.actions).filter(([, s]) => s.frames !== 0).sort((a, b) => b[1].max - a[1].max).slice(0, 4).map(([k, s]) => `${k}:max${s.max}/p95 ${s.p95}/j${s.jank50}`).join("  ");
  console.error(`${sc.padEnd(22)} ${worst}`);
}
if (outFile) writeFileSync(outFile, JSON.stringify({ host, mode, results }, null, 1));
ws.close(); proc.kill("SIGKILL"); process.exit(0);
