import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (p: string): string => fs.readFileSync(path.join(root, p), "utf8");
const scenesIn = (md: string): string[] => [...new Set([...md.matchAll(/\?scene=([a-z0-9-]+)\)/g)].map((m) => m[1]))];

describe("README hub tables match the shipped scenes", () => {
  it("EN and KO READMEs list the same 24 hubs, each an existing scene", () => {
    const en = scenesIn(read("README.md")).sort();
    const ko = scenesIn(read("README.ko.md")).sort();
    expect(en).toHaveLength(24);
    expect(ko).toEqual(en);
    for (const id of en) expect(fs.existsSync(path.join(root, "public", "scenes", id)), id).toBe(true);
  });

  it("docs/hub-feed-status.md has one numbered row per hub and is linked from the README", () => {
    const rows = read("docs/hub-feed-status.md").split("\n").filter((l) => /^\| \d+ \|/.test(l));
    expect(rows).toHaveLength(24);
    expect(rows.map((r) => Number(r.split("|")[1]))).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    expect(read("README.md")).toContain("docs/hub-feed-status.md");
  });
});
