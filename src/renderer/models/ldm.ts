/**
 * LDM: compact triangle meshes built by tools/models (Blender scripts).
 *
 *   'LDM1' | u32 headerLength | JSON header | vertices
 *   vertex = i16 x,y,z (quantised to the header bounds) | i8 normal x,y,z | u8 material slot
 *
 * Model axes: +X forward, +Y left, +Z up, meters. z = 0 is the ground (or waterline).
 */

/** `clear` = translucent roof glazing (drawn in a blended pass, see sprites.ts). */
export type SlotKind = "solid" | "glass" | "light" | "dark" | "clear";

export interface LdmSlot {
  name: string;
  color: string;
  kind: SlotKind;
}

export interface LdmModel {
  name: string;
  vertexCount: number;
  min: [number, number, number];
  max: [number, number, number];
  slots: LdmSlot[];
  /** Nominal real-world size in meters (length along X, width along Y, height). */
  length: number;
  width: number;
  height: number;
  class?: string;
  icao?: string[];
  /** Interleaved vertex bytes (10 per vertex). */
  vertices: Uint8Array;
}

export const LDM_STRIDE = 10;

export function parseLdm(buffer: ArrayBuffer): LdmModel {
  const view = new DataView(buffer);
  if (buffer.byteLength < 12 || view.getUint32(0, false) !== 0x4c444d31) {
    throw new Error("Not an LDM1 model");
  }
  const headerLen = view.getUint32(4, true);
  const json = new TextDecoder().decode(new Uint8Array(buffer, 8, headerLen));
  const header = JSON.parse(json) as Omit<LdmModel, "vertices">;
  const offset = 8 + headerLen;
  const bytes = header.vertexCount * LDM_STRIDE;
  if (offset + bytes > buffer.byteLength) throw new Error(`LDM ${header.name}: truncated vertex data`);
  return {
    ...header,
    length: header.length ?? header.max[0] - header.min[0],
    width: header.width ?? header.max[1] - header.min[1],
    height: header.height ?? header.max[2],
    vertices: new Uint8Array(buffer, offset, bytes),
  };
}

/** Content hash per model, from the build (vite.config.ts). Empty under tests and unknown names. */
const LDM_VERSIONS: Readonly<Record<string, string>> =
  typeof __LDM_VERSIONS__ !== "undefined" ? __LDM_VERSIONS__ : {};

/** The URL a model is fetched from: the gzip copy when the browser can inflate it, versioned when the build knows its hash. */
export function modelUrl(baseUrl: string, name: string, gzip: boolean): string {
  const v = LDM_VERSIONS[name];
  return `${baseUrl}${name}.ldm${gzip ? ".gz" : ""}${v ? `?v=${v}` : ""}`;
}

/** Inflate a gzip body (magic 1f 8b); anything else (already inflated by the network stack) passes through. */
export async function inflateIfGzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (head.length < 2 || head[0] !== 0x1f || head[1] !== 0x8b) return buf;
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

async function fetchBytes(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.arrayBuffer();
}

/**
 * Model bytes, preferring the gzip copy written at build time (4-8x smaller: Cloudflare Pages does
 * not compress octet-stream). Falls back to the raw `.ldm` when the copy is missing (dev server, a
 * model added after the build) or the browser has no `DecompressionStream`.
 */
async function fetchModelBytes(baseUrl: string, name: string): Promise<ArrayBuffer> {
  if (name in LDM_VERSIONS && typeof DecompressionStream !== "undefined") {
    try {
      return await inflateIfGzip(await fetchBytes(modelUrl(baseUrl, name, true)));
    } catch {
      // fall through to the uncompressed file
    }
  }
  return fetchBytes(modelUrl(baseUrl, name, false));
}

/** Lazy loader: `get` returns the model once it has arrived and starts the download otherwise. */
export class ModelLibrary {
  private readonly models = new Map<string, LdmModel | null>();
  private readonly pending = new Set<string>();

  constructor(private readonly baseUrl = "/models/") {}

  get(name: string): LdmModel | null {
    const hit = this.models.get(name);
    if (hit !== undefined) return hit;
    if (!this.pending.has(name) && typeof fetch !== "undefined") {
      this.pending.add(name);
      fetchModelBytes(this.baseUrl, name)
        .then((buf) => this.models.set(name, parseLdm(buf)))
        .catch((err) => {
          console.warn(`[LiveDiorama] model ${name} unavailable:`, err);
          this.models.set(name, null);
        })
        .finally(() => this.pending.delete(name));
    }
    return null;
  }

  /** True once the model has arrived or failed for good (no download pending). */
  settled(name: string): boolean {
    return this.models.has(name);
  }

  /** Start downloading a set of models ahead of first use. */
  preload(names: readonly string[]): void {
    for (const n of names) this.get(n);
  }
}
