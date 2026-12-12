// CPU profile of one scene during a scripted action, mapped to TS sources via the public sourcemaps.
// Runs on CI or the workbench VM, never on the operator Mac (2026-12-12).
// Usage: CHROME_BIN=... node profile-ci.mjs <url> <action: load|tilt|rotate|pinch|zoomout> [mobile]
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const [url, action = "load", mode = "desktop"] = process.argv.slice(2);
const mobile = mode === "mobile";
const CHROME = process.env.CHROME_BIN;
const port = 9200 + Math.floor(Math.random() * 500);
const proc = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(path.join(os.tmpdir(), "ldp-"))}`,
  "--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let page;
for (let i = 0; i < 100 && !page; i++) { try { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page"); } catch {} if (!page) await sleep(200); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pend = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const maps = new Map();
async function loadMap(u) {
  if (maps.has(u)) return; maps.set(u, null);
  try {
    const sm = await (await fetch(u + ".map")).json();
    const lines = []; let src = 0, ol = 0;
    for (const gl of sm.mappings.split(";")) { const segs = []; let gc = 0; if (gl) for (const s of gl.split(",")) { const v = []; let sh = 0, val = 0; for (const ch of s) { const d = B64.indexOf(ch); val += (d & 31) << sh; if (d & 32) sh += 5; else { v.push(val & 1 ? -(val >> 1) : val >> 1); val = 0; sh = 0; } } gc += v[0]; if (v.length > 1) { src += v[1]; ol += v[2]; segs.push([gc, src, ol]); } } lines.push(segs); }
    maps.set(u, { sm, lines });
  } catch {}
}
function lookup(u, line, col) {
  const m = maps.get(u); if (!m) return "?"; const segs = m.lines[line]; if (!segs?.length) return "?";
  let best = 0; for (let i = 0; i < segs.length; i++) if (segs[i][0] <= col) best = i;
  const s = segs[best]; return `${m.sm.sources[s[1]].replace(/^(\.\.\/)+/, "")}:${s[2] + 1}`;
}

const W = mobile ? 390 : 1280, H = mobile ? 844 : 800;
await send("Page.enable"); await send("Profiler.enable"); await send("Profiler.setSamplingInterval", { interval: 500 });
await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: mobile ? 2 : 1, mobile });
if (action === "load") await send("Profiler.start");
await send("Page.navigate", { url });
await sleep(action === "load" ? 20000 : 14000);
const ACT = {
  tilt: `(async()=>{const c=document.querySelector("canvas");const r=c.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;const pe=(t,yy)=>c.dispatchEvent(new PointerEvent(t,{pointerId:1,pointerType:"mouse",clientX:x,clientY:yy,button:2,buttons:t==="pointerup"?0:2,bubbles:true}));pe("pointerdown",y+100);for(let i=1;i<=50;i++){pe("pointermove",y+100-200*i/50);await new Promise(r=>setTimeout(r,16));}pe("pointerup",y-100);await new Promise(r=>setTimeout(r,3000));})()`,
  rotate: `(async()=>{const c=document.querySelector("canvas");const r=c.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;const pe=(t,xx)=>c.dispatchEvent(new PointerEvent(t,{pointerId:1,pointerType:"mouse",clientX:xx,clientY:y,button:2,buttons:t==="pointerup"?0:2,bubbles:true}));pe("pointerdown",x-200);for(let i=1;i<=60;i++){pe("pointermove",x-200+400*i/60);await new Promise(r=>setTimeout(r,16));}pe("pointerup",x+200);await new Promise(r=>setTimeout(r,3000));})()`,
  zoomin: `(async()=>{const c=document.querySelector("canvas");const r=c.getBoundingClientRect();for(let i=0;i<24;i++){c.dispatchEvent(new WheelEvent("wheel",{deltaY:-120,clientX:r.left+r.width/2,clientY:r.top+r.height/2,bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,40));}await new Promise(r=>setTimeout(r,4000));})()`,
  zoomout: `(async()=>{const c=document.querySelector("canvas");for(let i=0;i<36;i++){c.dispatchEvent(new WheelEvent("wheel",{deltaY:120,clientX:640,clientY:400,bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,40));}await new Promise(r=>setTimeout(r,3000));})()`,
};
if (action !== "load") {
  await send("Profiler.start");
  await send("Runtime.evaluate", { expression: ACT[action], awaitPromise: true });
}
const { result } = await send("Profiler.stop");
const p = result.profile;
for (const n of p.nodes) if (n.callFrame.url.includes("/assets/")) await loadMap(n.callFrame.url);
const byId = new Map(p.nodes.map((n) => [n.id, n]));
const parent = new Map(); for (const n of p.nodes) for (const c of n.children || []) parent.set(c, n.id);
const name = (n) => { const cf = n.callFrame; return cf.url.includes("/assets/") ? `${lookup(cf.url, cf.lineNumber, cf.columnNumber)}(${cf.functionName || "anon"})` : `[${cf.functionName || "?"}]`; };
const self = new Map(); const total = (p.endTime - p.startTime) / 1000;
for (let i = 0; i < p.samples.length; i++) self.set(p.samples[i], (self.get(p.samples[i]) || 0) + (p.timeDeltas[i] || 0) / 1000);
const agg = new Map(), chains = new Map();
for (const [nid, ms] of self) {
  const n = byId.get(nid); const k = name(n); agg.set(k, (agg.get(k) || 0) + ms);
  const ch = [k]; let q = parent.get(nid); for (let i = 0; i < 7 && q; i++) { ch.push(name(byId.get(q))); q = parent.get(q); }
  const ck = ch.join(" <- "); chains.set(ck, (chains.get(ck) || 0) + ms);
}
console.log(`profile ${action} ${url} ${total.toFixed(0)}ms`);
for (const [k, ms] of [...agg].sort((a, b) => b[1] - a[1]).slice(0, 18)) console.log(`${ms.toFixed(0).padStart(6)}ms  ${k}`);
console.log("--chains");
for (const [k, ms] of [...chains].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`${ms.toFixed(0).padStart(6)}ms  ${k}`);
ws.close(); proc.kill("SIGKILL"); process.exit(0);
