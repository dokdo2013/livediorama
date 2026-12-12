// Merge interact.mjs results into one markdown table: per scene and action, worst frame and p95 (before -> after).
import { readFileSync, readdirSync } from "node:fs";
const dir = process.argv[2] || "results";
const runs = {};
for (const f of readdirSync(dir, { recursive: true })) {
  if (!String(f).endsWith(".json")) continue;
  const j = JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  const tag = String(f).includes("before") ? "before" : "after";
  for (const [scene, r] of Object.entries(j.results)) for (const [a, v] of Object.entries(r.actions)) {
    const k = `${j.mode}|${scene}|${a}`;
    (runs[k] ??= {})[tag] = v;
  }
}
const rows = Object.entries(runs).sort();
console.log("| mode | scene | action | max ms before→after | p95 before→after | frames>100ms before→after |\n|---|---|---|---|---|---|");
for (const [k, v] of rows) {
  const [m, s, a] = k.split("|");
  const b = v.before ?? {}, n = v.after ?? {};
  console.log(`| ${m} | ${s} | ${a} | ${b.max ?? "-"}→${n.max ?? "-"} | ${b.p95 ?? "-"}→${n.p95 ?? "-"} | ${b.jank100 ?? "-"}→${n.jank100 ?? "-"} |`);
}
