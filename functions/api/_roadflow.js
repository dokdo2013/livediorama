/**
 * Pure road-flow helpers for /api/traffic (no Workers globals → unit-testable).
 * - TomTom Flow Segment validity checks and multi-probe averaging
 * - Seoul Open Data Plaza TrafficInfo XML parsing (TOPIS link speeds)
 * - Korea National ITS trafficInfo parsing (JSON or XML)
 */

/**
 * Validates one TomTom flowSegmentData object.
 * Rejects free-flow ≤ 0 (e.g. Port of Los Angeles centre returned 0/0), non-finite or absurd
 * current speeds, and zero current speed on an open road with low confidence.
 */
export function validTomTomSegment(seg) {
  if (!seg || typeof seg !== "object") return null;
  const free = Number(seg.freeFlowSpeed);
  const curr = Number(seg.currentSpeed);
  if (!Number.isFinite(free) || free <= 0) return null;
  if (!Number.isFinite(curr) || curr < 0) return null;
  if (curr > Math.max(160, free * 2.5)) return null;
  const confidence = typeof seg.confidence === "number" ? seg.confidence : null;
  const closed = Boolean(seg.roadClosure);
  if (curr === 0 && !closed && (confidence == null || confidence < 0.6)) return null;
  return { currentSpeedKmh: curr, freeFlowSpeedKmh: free, confidence, roadClosure: closed };
}

/** Converts current/free-flow speeds into the public traffic payload fields. */
export function flowFromSpeeds(currentKmh, freeFlowKmh, extra = {}) {
  const free = Math.max(10, freeFlowKmh);
  const curr = Math.max(4, currentKmh);
  const ratio = Math.max(0.22, Math.min(1.15, curr / free));
  const congestion = Math.max(0, Math.min(1, 1 - ratio));
  return {
    live: true,
    currentSpeedKmh: Math.round(curr),
    freeFlowSpeedKmh: Math.round(free),
    speedFactor: Number(ratio.toFixed(2)),
    congestion: Number(congestion.toFixed(2)),
    densityBoost: Number((1 + congestion * 0.48).toFixed(2)),
    roadClosure: false,
    confidence: null,
    ...extra,
  };
}

/** Averages validated TomTom samples into one flow payload (null when none are valid). */
export function aggregateTomTom(samples) {
  const valid = (samples || []).filter(Boolean);
  if (valid.length === 0) return null;
  const n = valid.length;
  const curr = valid.reduce((s, v) => s + v.currentSpeedKmh, 0) / n;
  const free = valid.reduce((s, v) => s + v.freeFlowSpeedKmh, 0) / n;
  const confs = valid.map((v) => v.confidence).filter((c) => typeof c === "number");
  return flowFromSpeeds(curr, free, {
    provider: "TomTom Live Traffic",
    roadClosure: valid.some((v) => v.roadClosure),
    confidence: confs.length ? Number((confs.reduce((s, c) => s + c, 0) / confs.length).toFixed(2)) : null,
    samples: n,
  });
}

/** Seoul TrafficInfo XML → [{ linkId, speedKmh, travelTimeSec }]. */
export function parseSeoulTrafficXml(xml) {
  const text = String(xml || "");
  const out = [];
  const rowRe = /<row>([\s\S]*?)<\/row>/g;
  let m;
  while ((m = rowRe.exec(text))) {
    const row = m[1];
    const link = row.match(/<link_id>\s*([^<]+?)\s*<\/link_id>/);
    const spd = row.match(/<prcs_spd>\s*([0-9.]+)\s*<\/prcs_spd>/);
    const tt = row.match(/<prcs_trv_time>\s*([0-9.]+)\s*<\/prcs_trv_time>/);
    if (!spd) continue;
    const speed = Number(spd[1]);
    if (!Number.isFinite(speed) || speed <= 0 || speed > 160) continue;
    out.push({
      linkId: link ? link[1] : "",
      speedKmh: speed,
      travelTimeSec: tt ? Number(tt[1]) : null,
    });
  }
  return out;
}

function itsCreatedMs(created) {
  const m = String(created || "").match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/);
  if (!m) return NaN;
  // ITS timestamps are KST (UTC+9)
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 9, +m[5], +m[6]);
}

/**
 * Korea National ITS trafficInfo (JSON body.items or XML <item>) → speeds.
 * Items older than maxAgeMs are dropped so the public "test" key's 2020 sample data (or a stale
 * upstream) is never reported as live.
 */
export function parseItsTraffic(raw, nowMs = Date.now(), maxAgeMs = 60 * 60 * 1000) {
  const items = [];
  let data = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("{")) {
      try {
        data = JSON.parse(trimmed);
      } catch {
        data = null;
      }
    } else {
      const itemRe = /<item>([\s\S]*?)<\/item>/g;
      let m;
      while ((m = itemRe.exec(trimmed))) {
        const body = m[1];
        const pick = (tag) => {
          const mm = body.match(new RegExp(`<${tag}>\\s*([^<]*?)\\s*</${tag}>`));
          return mm ? mm[1] : "";
        };
        items.push({ linkId: pick("linkId"), speed: pick("speed"), createdDate: pick("createdDate"), roadName: pick("roadName") });
      }
      data = null;
    }
  }
  if (data && typeof data === "object") {
    const list = data?.body?.items;
    const arr = Array.isArray(list) ? list : Array.isArray(list?.item) ? list.item : [];
    for (const it of arr) items.push(it);
  }
  const out = [];
  for (const it of items) {
    const speed = Number(it?.speed);
    if (!Number.isFinite(speed) || speed <= 0 || speed > 160) continue;
    const created = itsCreatedMs(it?.createdDate);
    if (!Number.isFinite(created) || nowMs - created > maxAgeMs || created - nowMs > 10 * 60 * 1000) continue;
    out.push({ linkId: String(it?.linkId || ""), speedKmh: speed, roadName: String(it?.roadName || "") });
  }
  return out;
}

/**
 * ITS payload → { samples, status } for the /api/traffic `itsStatus` diagnostic. status is a short
 * tag that never contains the key or URL: "ok", "rc_<resultCode>" (ITS refused the call, e.g. quota
 * or key errors come back as HTTP 200 with a non-zero header.resultCode), "parse_empty" (valid
 * answer but no usable, fresh link speed), "not_json", or "empty" (no body at all).
 */
export function describeItsPayload(raw, nowMs = Date.now(), maxAgeMs = 60 * 60 * 1000) {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text || text === "{}") return { samples: [], status: "empty" };
  const samples = parseItsTraffic(text, nowMs, maxAgeMs);
  if (samples.length > 0) return { samples, status: "ok" };
  if (text.startsWith("{")) {
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      return { samples, status: "not_json" };
    }
    const rc = data?.header?.resultCode;
    if (rc !== undefined && rc !== null && String(rc) !== "0") {
      return { samples, status: `rc_${String(rc).replace(/[^0-9A-Za-z_-]/g, "").slice(0, 12)}` };
    }
    return { samples, status: "parse_empty" };
  }
  if (text.startsWith("<")) {
    const rc = text.match(/<resultCode>\s*([^<\s]{1,12})\s*<\/resultCode>/);
    if (rc && rc[1] !== "0") return { samples, status: `rc_${rc[1].replace(/[^0-9A-Za-z_-]/g, "")}` };
    return { samples, status: "parse_empty" };
  }
  return { samples, status: "not_json" };
}

/** Short tag for a failed fetch(): "timeout" for aborts, otherwise "net_<ErrorName>". */
export function itsFetchErrorTag(err) {
  const name = String((err && err.name) || "Error");
  if (name === "TimeoutError" || name === "AbortError") return "timeout";
  return `net_${name.replace(/[^0-9A-Za-z_]/g, "").slice(0, 24)}`;
}

/**
 * True when the relay was reached and declined for quota reasons (its own monthly pace "budget" or an
 * ITS resultCode "rc_*"): a direct call would then only burn the shared monthly allowance.
 * Network errors, timeouts and plain 5xx (relay or tunnel down) return false so the Worker may go direct.
 */
export function itsRelayRefused(status) {
  const s = String(status || "");
  return /(^|[:=_])budget\b/.test(s) || /(^|[:=])rc_/.test(s);
}

/** HMAC message the Worker signs for the relay's ITS route (distinct from the ADS-B route). */
export function itsRelaySignatureMessage(ts, sceneId) {
  return `${ts}\nits\n${sceneId}`;
}

/** Mean current speed vs. a nominal free-flow reference (Korean feeds report current speed only). */
export function flowFromKoreanSpeeds(samples, freeFlowKmh, provider) {
  const list = (samples || []).filter((s) => s && Number.isFinite(s.speedKmh) && s.speedKmh > 0);
  if (list.length === 0) return null;
  const mean = list.reduce((s, v) => s + v.speedKmh, 0) / list.length;
  return flowFromSpeeds(mean, freeFlowKmh || 50, { provider, samples: list.length, confidence: null });
}
