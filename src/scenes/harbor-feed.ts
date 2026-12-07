import { shipCategoryKey, t, type MessageKey } from "../i18n";
import { classifyHarborZone } from "./registry";
import type { DioramaCamera } from "../core/camera";
import type { HarborEventItem, RenderedVessel, SceneManifest } from "../types/diorama";

/**
 * Clock face for a system log line, in the scene's own time zone.
 *
 * The panel clock and the vessel lines both use the scene's offset; a system line used to be pinned
 * to KST, so Hong Kong logged 13:59 next to a 15:29 clock and New York logged 17:31 next to 03:31
 * (2026-12-07 review of the Hong Kong and Grand Central scenes). The caller passes the same clock
 * text it shows in the panel.
 */
export function formatClockShort(displayTimeStr: string): string {
  const hhmm = (displayTimeStr ?? "").slice(0, 5);
  return /^\d{2}:\d{2}$/.test(hhmm) ? hhmm : "--:--";
}

/**
 * Epoch of the line's moment in the scene's clock.
 *
 * A system line is written "now", but "now" must be the scene clock, not the host clock: in replay
 * the panel shows a recorded moment, and stamping the host wall clock with the scene offset gave a
 * line 4 h 41 min away from the clock (2026-12-07 Grand Central review: clock 04:58 EST, log 00:17).
 */
export function sceneEpoch(displayEpochMs: number): number {
  return Number.isFinite(displayEpochMs) ? displayEpochMs : Date.now();
}

export class HarborEventFeed {
  events: HarborEventItem[] = [];
  private readonly lastEventByVessel = new Map<string, { zoneKey: string; at: number }>();
  readonly maxEvents = 28;

  clear(): void {
    this.events = [];
    this.lastEventByVessel.clear();
  }

  pushSystem(
    key: MessageKey,
    vars: Record<string, string | number> | null = null,
    displayTimeStr?: string
  ): void {
    this.events.unshift({
      id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      vesselId: null,
      // The scene clock, not the host clock: in replay these differ by design.
      time: formatClockShort(
        displayTimeStr ?? this.clockTextFor(this.lastEpochMs)
      ),
      key,
      vars,
      kind: "system",
    });
    if (this.events.length > this.maxEvents) this.events.pop();
  }

  /** The scene clock of the last frame, so a system line shares the panel clock. */
  private lastClock = "";
  private lastEpochMs = Date.now();

  /** Clock face for an epoch, in the same offset the panel uses. */
  private offsetMin = 540;
  /** Zone label shown nowhere in the log yet, kept so a header can use it later. */
  tzLabel = "KST";

  setTimezone(offsetMin: number, label?: string): void {
    this.offsetMin = offsetMin;
    if (label) this.tzLabel = label;
  }

  private clockTextFor(epochMs: number): string {
    const local = new Date(epochMs + this.offsetMin * 60 * 1000);
    return `${String(local.getUTCHours()).padStart(2, "0")}:${String(local.getUTCMinutes()).padStart(2, "0")}`;
  }

  setClock(displayTimeStr: string, displayEpochMs = Date.now()): void {
    this.lastClock = displayTimeStr;
    this.lastEpochMs = sceneEpoch(displayEpochMs);
  }

  /** The scene clock text of the last frame (used when a system line has no explicit clock). */
  get clockText(): string {
    return this.lastClock || this.clockTextFor(this.lastEpochMs);
  }

  observe(
    vessels: readonly RenderedVessel[],
    displayTimeStr: string,
    scene: SceneManifest,
    displayEpochMs?: number
  ): void {
    this.lastClock = displayTimeStr;
    if (displayEpochMs !== undefined) this.lastEpochMs = sceneEpoch(displayEpochMs);
    const now = Date.now();
    for (const v of vessels) {
      const zoneKey = classifyHarborZone(v.lon, v.lat, scene);
      const prev = this.lastEventByVessel.get(v.id);
      const isMoving = (v.sog || 0) >= 1.2;
      const cat = shipCategoryKey(v.shipType);

      if (prev && prev.zoneKey === zoneKey && now - prev.at < 45000) {
        continue;
      }

      if (zoneKey === "zoneBridge" && isMoving) {
        this.record(v, zoneKey, "logBridgePass", { name: v.name }, displayTimeStr, "bridge");
      } else if (cat === "passenger" && isMoving && (!prev || prev.zoneKey !== zoneKey)) {
        this.record(v, zoneKey, "logFerryDepart", { name: v.name }, displayTimeStr, "ferry");
      } else if (isMoving && (!prev || prev.zoneKey !== zoneKey)) {
        this.record(
          v,
          zoneKey,
          "logUnderway",
          { name: v.name, sog: v.sog.toFixed(1), zoneKey },
          displayTimeStr,
          "move"
        );
      } else if (!prev && (v.length || 0) >= 90) {
        this.record(v, zoneKey, "logBerth", { name: v.name, zoneKey }, displayTimeStr, "berth");
      }
    }
  }

  private record(
    vessel: RenderedVessel,
    zoneKey: string,
    key: MessageKey,
    vars: Record<string, string | number>,
    displayTimeStr: string,
    kind: HarborEventItem["kind"]
  ): void {
    this.lastEventByVessel.set(vessel.id, { zoneKey, at: Date.now() });
    this.events.unshift({
      id: `${vessel.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      vesselId: vessel.id,
      time: displayTimeStr.slice(0, 5),
      key,
      vars,
      kind,
    });
    if (this.events.length > this.maxEvents) {
      this.events.pop();
    }
  }

  formatEvent(ev: HarborEventItem): string {
    const vars = ev.vars ? { ...ev.vars } : null;
    if (vars && typeof vars.zoneKey === "string") {
      vars.zone = t(vars.zoneKey as MessageKey);
    }
    return t(ev.key as MessageKey, vars);
  }
}

export class TvDirector {
  enabled = false;
  currentId: string | null = null;
  switchedAt = 0;
  readonly dwellMs = 14000;

  toggle(): boolean {
    this.enabled = !this.enabled;
    if (!this.enabled) {
      this.currentId = null;
    } else {
      this.switchedAt = 0;
    }
    return this.enabled;
  }

  stop(): void {
    this.enabled = false;
    this.currentId = null;
  }

  update(
    vessels: readonly RenderedVessel[],
    camera: DioramaCamera,
    scene: SceneManifest
  ): string | null {
    if (!this.enabled || vessels.length === 0) return null;
    const now = Date.now();
    const { minLat, maxLat, minLon, maxLon } = scene.bbox;
    const inHarbor = vessels.filter(
      (v) => v.lat >= minLat && v.lat <= maxLat && v.lon >= minLon && v.lon <= maxLon
    );
    const candidates = inHarbor.length > 0 ? inHarbor : vessels;

    const moving = candidates
      .filter((v) => (v.sog || 0) > 0.6)
      .sort((a, b) => (b.length || 0) + (b.sog || 0) * 10 - ((a.length || 0) + (a.sog || 0) * 10));
    const pool = moving.length > 0 ? moving : candidates.slice(0, 8);

    const existing = pool.find((v) => v.id === this.currentId);
    if (!existing || now - this.switchedAt > this.dwellMs) {
      const idx = existing ? (pool.indexOf(existing) + 1) % pool.length : 0;
      const pick = pool[idx];
      this.currentId = pick.id;
      this.switchedAt = now;
    }

    const target = vessels.find((v) => v.id === this.currentId);
    if (target) {
      camera.focusOn(target.x, target.y, 0.34);
      return target.id;
    }
    return null;
  }
}
