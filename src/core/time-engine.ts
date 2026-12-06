import type { LightingState, ReplaySpeed, ThemeMode, ThemeName } from "../types/diorama";

const REPLAY_WINDOW_SEC = 6 * 3600;

export class TimeEngine {
  mode: "live" | "replay" = "replay";
  playing = true;
  speed: ReplaySpeed = 180;
  replayProgress = 0.22;
  recordedAtMs: number = Date.now();
  themeMode: ThemeMode = "auto";
  tzOffsetMin = 540;
  tzLabel = "KST";

  setTimezone(offsetMin: number, label: string): void {
    this.tzOffsetMin = offsetMin;
    this.tzLabel = label;
  }

  setMode(mode: "live" | "replay"): void {
    if (mode !== "live" && mode !== "replay") return;
    this.mode = mode;
  }

  setRecordedAt(isoString: string): void {
    const parsed = Date.parse(isoString);
    if (!Number.isNaN(parsed)) {
      this.recordedAtMs = parsed;
    }
  }

  setSpeed(speed: ReplaySpeed): void {
    this.speed = speed;
  }

  setProgress(p: number): void {
    const n = Number(p);
    if (!Number.isFinite(n)) return;
    this.replayProgress = Math.max(0, Math.min(1, n));
  }

  togglePlay(): boolean {
    this.playing = !this.playing;
    return this.playing;
  }

  tick(dtSec: number): void {
    if (this.mode === "replay" && this.playing) {
      const deltaProgress = (dtSec * this.speed) / REPLAY_WINDOW_SEC;
      this.replayProgress = (this.replayProgress + deltaProgress) % 1;
    }
  }

  getDisplayEpochMs(): number {
    if (this.mode === "live") {
      return Date.now();
    }
    const startMs = this.recordedAtMs - REPLAY_WINDOW_SEC * 1000;
    return startMs + this.replayProgress * REPLAY_WINDOW_SEC * 1000;
  }

  getLocalTimeString(includeSeconds = true): string {
    const local = new Date(this.getDisplayEpochMs() + this.tzOffsetMin * 60 * 1000);
    const hh = String(local.getUTCHours()).padStart(2, "0");
    const mm = String(local.getUTCMinutes()).padStart(2, "0");
    if (!includeSeconds) return `${hh}:${mm}`;
    const ss = String(local.getUTCSeconds()).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
  }

  getKstTimeString(includeSeconds = true): string {
    return this.getLocalTimeString(includeSeconds);
  }

  getLightingState(): LightingState {
    if (this.themeMode === "day") return { night: 0, dusk: 0, phase: "day" };
    if (this.themeMode === "dusk") return { night: 0.42, dusk: 0.85, phase: "dusk" };
    if (this.themeMode === "night") return { night: 0.92, dusk: 0.12, phase: "night" };

    const local = new Date(this.getDisplayEpochMs() + this.tzOffsetMin * 60 * 1000);
    const hour = local.getUTCHours() + local.getUTCMinutes() / 60;

    if (hour >= 8 && hour <= 16.5) {
      return { night: 0, dusk: 0, phase: "day" };
    }
    if (hour > 16.5 && hour < 19.2) {
      const t = (hour - 16.5) / 2.7;
      const dusk = Math.sin(t * Math.PI);
      const night = Math.min(0.92, t * 0.95);
      return { night, dusk, phase: resolveHudTheme(night, dusk) };
    }
    if (hour >= 5.2 && hour < 8) {
      const t = (hour - 5.2) / 2.8;
      const dusk = Math.sin(t * Math.PI) * 0.75;
      const night = Math.max(0, (1 - t) * 0.92);
      return { night, dusk, phase: resolveHudTheme(night, dusk) };
    }
    return { night: 0.9, dusk: 0.08, phase: "night" };
  }
}

/**
 * Opus Design Review Auto HUD Snap Rule:
 * Map continues smooth color interpolation, while HUD snaps cleanly across 3 verified palettes.
 */
export function resolveHudTheme(night: number, dusk: number): ThemeName {
  if (night > 0.55) return "night";
  if (dusk > 0.35) return "dusk";
  return "day";
}
