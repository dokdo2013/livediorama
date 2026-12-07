/**
 * Configurable rendering performance & visual quality settings.
 * Supports Auto device-aware detection, 3 built-in presets (low / medium / high),
 * custom per-feature overrides, localStorage persistence, and ?perf= URL parameter.
 */

export type RenderPresetId = "auto" | "low" | "medium" | "high" | "custom";
export type ResolvedRenderTier = "low" | "medium" | "high";
export type ResolutionCap = 1 | 1.5 | 2;
export type FpsLimit = 30 | 60 | 0; // 0 = Native display refresh rate
export type TrafficDensity = "off" | "reduced" | "full";

export interface RenderSettings {
  preset: RenderPresetId;
  resolutionCap: ResolutionCap;
  fpsLimit: FpsLimit;
  shadows: boolean;
  trafficDensity: TrafficDensity;
  ambientEffects: boolean;
  showFps: boolean;
}

export interface ResolvedRenderConfig {
  tier: ResolvedRenderTier;
  effectiveDpr: number;
  resolutionCap: ResolutionCap;
  fpsLimit: FpsLimit;
  shadows: boolean;
  trafficScale: number;
  ambientEffects: boolean;
  particleScale: number;
  staticCacheMarginPx: number;
  rebakeIntervalMs: number;
  showFps: boolean;
}

export interface DeviceCapabilities {
  viewportW: number;
  viewportH: number;
  devicePixelRatio: number;
  hardwareConcurrency?: number;
  deviceMemoryGb?: number;
  coarsePointer?: boolean;
  reducedMotion?: boolean;
}

const STORAGE_KEY = "livediorama:render-settings:v1";

export const PRESET_CONFIGS: Record<
  ResolvedRenderTier,
  Omit<RenderSettings, "preset" | "showFps">
> = {
  low: {
    resolutionCap: 1,
    fpsLimit: 30,
    shadows: false,
    trafficDensity: "off",
    ambientEffects: false,
  },
  medium: {
    resolutionCap: 1.5,
    fpsLimit: 60,
    shadows: true,
    trafficDensity: "reduced",
    ambientEffects: true,
  },
  high: {
    resolutionCap: 2,
    fpsLimit: 60,
    shadows: true,
    trafficDensity: "full",
    ambientEffects: true,
  },
};

export function detectDeviceCapabilities(): DeviceCapabilities {
  if (typeof window === "undefined") {
    return { viewportW: 1280, viewportH: 800, devicePixelRatio: 1, hardwareConcurrency: 8 };
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    viewportW: window.innerWidth || 1280,
    viewportH: window.innerHeight || 800,
    devicePixelRatio: window.devicePixelRatio || 1,
    hardwareConcurrency: nav.hardwareConcurrency,
    deviceMemoryGb: nav.deviceMemory,
    coarsePointer:
      typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches,
    reducedMotion:
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
}

/** Chooses a balanced default rendering tier for the current phone, tablet, or desktop. */
export function detectAutoTier(caps: DeviceCapabilities): ResolvedRenderTier {
  if (caps.reducedMotion) return "low";
  if (
    (caps.hardwareConcurrency !== undefined && caps.hardwareConcurrency <= 2) ||
    (caps.deviceMemoryGb !== undefined && caps.deviceMemoryGb <= 2)
  ) {
    return "low";
  }
  const minDim = Math.min(caps.viewportW, caps.viewportH);
  if (minDim <= 640 || caps.coarsePointer) {
    return "medium";
  }
  if (caps.viewportW <= 1024) {
    return "medium";
  }
  return "high";
}

export function createSettingsForPreset(
  preset: Exclude<RenderPresetId, "custom">,
  caps: DeviceCapabilities,
  showFps = false
): RenderSettings {
  const tier = preset === "auto" ? detectAutoTier(caps) : preset;
  return {
    preset,
    ...PRESET_CONFIGS[tier],
    showFps,
  };
}

export function applyCustomOption(
  current: RenderSettings,
  patch: Partial<Omit<RenderSettings, "preset">>
): RenderSettings {
  const next: RenderSettings = { ...current, ...patch };
  // Keep showFps independent of preset identity.
  const onlyFps =
    Object.keys(patch).length === 1 && Object.prototype.hasOwnProperty.call(patch, "showFps");
  if (onlyFps) return next;

  // Check if the resulting values exactly match a named preset.
  for (const tier of ["low", "medium", "high"] as const) {
    const p = PRESET_CONFIGS[tier];
    if (
      next.resolutionCap === p.resolutionCap &&
      next.fpsLimit === p.fpsLimit &&
      next.shadows === p.shadows &&
      next.trafficDensity === p.trafficDensity &&
      next.ambientEffects === p.ambientEffects
    ) {
      return { ...next, preset: tier };
    }
  }
  return { ...next, preset: "custom" };
}

export function resolveRenderConfig(
  settings: RenderSettings,
  caps: DeviceCapabilities
): ResolvedRenderConfig {
  const autoTier = detectAutoTier(caps);
  const base =
    settings.preset === "auto"
      ? PRESET_CONFIGS[autoTier]
      : {
          resolutionCap: settings.resolutionCap,
          fpsLimit: settings.fpsLimit,
          shadows: settings.shadows,
          trafficDensity: settings.trafficDensity,
          ambientEffects: settings.ambientEffects,
        };

  const tier: ResolvedRenderTier =
    settings.preset === "auto"
      ? autoTier
      : settings.preset === "custom"
        ? base.resolutionCap <= 1 || base.fpsLimit === 30
          ? "low"
          : base.resolutionCap >= 2 && base.trafficDensity === "full"
            ? "high"
            : "medium"
        : settings.preset;

  const rawDpr = Math.max(1, caps.devicePixelRatio || 1);
  const effectiveDpr = Math.min(rawDpr, base.resolutionCap);
  const trafficScale =
    base.trafficDensity === "off" ? 0 : base.trafficDensity === "reduced" ? 0.45 : 1;
  const particleScale = !base.ambientEffects ? 0 : tier === "low" ? 0.35 : tier === "medium" ? 0.7 : 1;
  const staticCacheMarginPx = tier === "low" ? 112 : tier === "medium" ? 168 : 224;
  const rebakeIntervalMs = tier === "low" ? 260 : tier === "medium" ? 160 : 110;

  return {
    tier,
    effectiveDpr,
    resolutionCap: base.resolutionCap,
    fpsLimit: base.fpsLimit,
    shadows: base.shadows,
    trafficScale,
    ambientEffects: base.ambientEffects,
    particleScale,
    staticCacheMarginPx,
    rebakeIntervalMs,
    showFps: settings.showFps,
  };
}

export function loadInitialRenderSettings(caps: DeviceCapabilities): RenderSettings {
  // 1. URL query override (?perf=auto|low|medium|high)
  if (typeof window !== "undefined") {
    const q = new URLSearchParams(window.location.search).get("perf")?.trim().toLowerCase();
    if (q === "auto" || q === "low" || q === "medium" || q === "high") {
      return createSettingsForPreset(q, caps, false);
    }
  }

  // 2. Saved localStorage preference
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<RenderSettings>;
        const preset = parsed.preset;
        if (
          preset === "auto" ||
          preset === "low" ||
          preset === "medium" ||
          preset === "high" ||
          preset === "custom"
        ) {
          const fallback = createSettingsForPreset(preset === "custom" ? "auto" : preset, caps);
          return {
            preset,
            resolutionCap:
              parsed.resolutionCap === 1 ||
              parsed.resolutionCap === 1.5 ||
              parsed.resolutionCap === 2
                ? parsed.resolutionCap
                : fallback.resolutionCap,
            fpsLimit:
              parsed.fpsLimit === 30 || parsed.fpsLimit === 60 || parsed.fpsLimit === 0
                ? parsed.fpsLimit
                : fallback.fpsLimit,
            shadows: typeof parsed.shadows === "boolean" ? parsed.shadows : fallback.shadows,
            trafficDensity:
              parsed.trafficDensity === "off" ||
              parsed.trafficDensity === "reduced" ||
              parsed.trafficDensity === "full"
                ? parsed.trafficDensity
                : fallback.trafficDensity,
            ambientEffects:
              typeof parsed.ambientEffects === "boolean"
                ? parsed.ambientEffects
                : fallback.ambientEffects,
            showFps: typeof parsed.showFps === "boolean" ? parsed.showFps : false,
          };
        }
      }
    } catch {
      // ignore malformed storage
    }
  }

  // 3. Default Auto profile
  return createSettingsForPreset("auto", caps, false);
}

export function saveRenderSettings(settings: RenderSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota / private mode
  }
}
