/**
 * Time & atmosphere engine:
 * - Supports Live (1x) and Timelapse Replay (60x / 180x / 360x) over a 6-hour window
 * - Computes KST local clock and realistic solar lighting phase (day / dusk / night)
 */
const REPLAY_WINDOW_SEC = 6 * 3600; // 6 hours represented by 0..1 progress

export class TimeEngine {
  constructor() {
    this.mode = "replay"; // "live" | "replay"
    this.playing = true;
    this.speed = 180; // 180x -> 6 hours replays in 120 seconds
    this.replayProgress = 0.22; // start with active ferries & harbor traffic visible
    this.recordedAtMs = Date.now();
    this.themeMode = "auto"; // "auto" | "day" | "dusk" | "night"
  }

  setMode(mode) {
    if (mode !== "live" && mode !== "replay") return;
    this.mode = mode;
  }

  setRecordedAt(isoString) {
    const parsed = Date.parse(isoString);
    if (!Number.isNaN(parsed)) {
      this.recordedAtMs = parsed;
    }
  }

  setSpeed(speed) {
    this.speed = Math.max(1, Number(speed) || 180);
  }

  setProgress(p) {
    const n = Number(p);
    if (!Number.isFinite(n)) return;
    this.replayProgress = Math.max(0, Math.min(1, n));
  }

  togglePlay() {
    this.playing = !this.playing;
    return this.playing;
  }

  tick(dtSec) {
    if (this.mode === "replay" && this.playing) {
      const deltaProgress = (dtSec * this.speed) / REPLAY_WINDOW_SEC;
      this.replayProgress = (this.replayProgress + deltaProgress) % 1;
    }
  }

  /**
   * Returns simulated or real UTC epoch ms for display clock & solar phase.
   */
  getDisplayEpochMs() {
    if (this.mode === "live") {
      return Date.now();
    }
    const startMs = this.recordedAtMs - REPLAY_WINDOW_SEC * 1000;
    return startMs + this.replayProgress * REPLAY_WINDOW_SEC * 1000;
  }

  /**
   * Format KST (UTC+9) HH:MM:SS string.
   */
  getKstTimeString() {
    const kst = new Date(this.getDisplayEpochMs() + 9 * 3600 * 1000);
    const hh = String(kst.getUTCHours()).padStart(2, "0");
    const mm = String(kst.getUTCMinutes()).padStart(2, "0");
    const ss = String(kst.getUTCSeconds()).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
  }

  /**
   * Compute ambient lighting weights: { night: 0..1, dusk: 0..1, phase: "day"|"dusk"|"night" }
   */
  getLightingState() {
    if (this.themeMode === "day") return { night: 0, dusk: 0, phase: "day" };
    if (this.themeMode === "dusk") return { night: 0.42, dusk: 0.85, phase: "dusk" };
    if (this.themeMode === "night") return { night: 0.92, dusk: 0.12, phase: "night" };

    // Auto mode: smooth Busan KST solar cycle
    const kst = new Date(this.getDisplayEpochMs() + 9 * 3600 * 1000);
    const hour = kst.getUTCHours() + kst.getUTCMinutes() / 60;

    if (hour >= 8 && hour <= 16.5) {
      return { night: 0, dusk: 0, phase: "day" };
    }
    if (hour > 16.5 && hour < 19.2) {
      const t = (hour - 16.5) / 2.7; // 0 -> 1
      const dusk = Math.sin(t * Math.PI);
      const night = Math.min(0.92, t * 0.95);
      return { night, dusk, phase: t < 0.65 ? "dusk" : "night" };
    }
    if (hour >= 5.2 && hour < 8) {
      const t = (hour - 5.2) / 2.8; // 0 -> 1
      const dusk = Math.sin(t * Math.PI) * 0.75;
      const night = Math.max(0, (1 - t) * 0.92);
      return { night, dusk, phase: t < 0.35 ? "night" : "dusk" };
    }
    return { night: 0.9, dusk: 0.08, phase: "night" };
  }
}
