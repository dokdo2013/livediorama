// Merge bench-ci.mjs results: per scene and action, before -> after for GPU-independent signals
// (static bakes, canvases created, JS time per frame) and frame intervals (software raster, relative only).
import { readFileSync, readdirSync } from "node:fs";
const dir = process.argv[2] || "results";
const runs = {};
for (const f of readdirSync(dir, { recursive: true })) {
  if (!String(f).endsWith(".json")) continue;
  const j = JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  const tag = String(f).includes("before") ? "before" : "after";
  for (const [scene, r] of Object.entries(j.results)) for (const [a, v] of Object.entries(r.actions)) (runs[`${j.mode}|${scene}|${a}`] ??= {})[tag] = v;
}
const x = (b, n, k) => `${b?.[k] ?? "-"}→${n?.[k] ?? "-"}`;
console.log("| mode | scene | action | static bakes | canvases | JS max ms | JS sum ms | frame max ms | frame p95 ms |\n|---|---|---|---|---|---|---|---|---|");
for (const [k, v] of Object.entries(runs).sort()) {
  const [m, s, a] = k.split("|");
  console.log(`| ${m} | ${s} | ${a} | ${x(v.before, v.after, "bakes")} | ${x(v.before, v.after, "canvases")} | ${x(v.before, v.after, "jsMax")} | ${x(v.before, v.after, "jsSum")} | ${x(v.before, v.after, "max")} | ${x(v.before, v.after, "p95")} |`);
}
