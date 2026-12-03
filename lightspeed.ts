// PURE logic for the "speed of light with a chocolate bar" video.
// No imports from remotion, three or react. Tested by scripts/selftest-lightspeed.ts

export type V3 = [number, number, number];
export interface CamKey { t: number; pos: V3; look: V3; fov: number }
export interface CamSample { pos: V3; look: V3; fov: number }
export interface Chunk { text: string; from: number; to: number }

// ---------- easing ----------
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
/** smooth 0..1 ramp between times a and b */
export const ramp = (t: number, a: number, b: number) =>
  b <= a ? (t >= b ? 1 : 0) : smooth((t - a) / (b - a));
export const fract = (x: number) => x - Math.floor(x);
export const easeOutBack = (x: number, s = 1.70158) => {
  const t = clamp01(x) - 1;
  return 1 + t * t * ((s + 1) * t + s);
};

// ---------- the physics (the numbers the script states) ----------
export const LAMBDA_CM = 12;            // full wavelength, cm
export const FREQ_HZ = 2.45e9;          // magnetron frequency printed on the oven
export const C_TRUE_KMS = 299792;       // true speed of light, km/s

/** electric field of the standing wave along the bar (x in cm) */
export const field = (x: number, lambda = LAMBDA_CM) => Math.cos((2 * Math.PI * x) / lambda);
/** heating is proportional to field squared */
export const heat = (x: number, lambda = LAMBDA_CM) => field(x, lambda) ** 2;
/** x positions of strong spots (antinodes) inside [lo, hi] */
export function antinodes(lo: number, hi: number, lambda = LAMBDA_CM): number[] {
  const out: number[] = [];
  const h = lambda / 2;
  for (let k = Math.ceil(lo / h - 1e-9); k * h <= hi + 1e-9; k++) out.push(k * h);
  return out;
}
/** x positions of weak spots (nodes) inside [lo, hi] */
export function nodes(lo: number, hi: number, lambda = LAMBDA_CM): number[] {
  const out: number[] = [];
  const h = lambda / 2;
  for (let k = Math.ceil(lo / h - 0.5 - 1e-9); (k + 0.5) * h <= hi + 1e-9; k++) out.push((k + 0.5) * h);
  return out;
}
/** c = wavelength x frequency, returned in km/s */
export const speedKms = (lambdaCm: number, fHz: number) => ((lambdaCm / 100) * fHz) / 1000;
/** displayed wave height; the pattern stays fixed in x and only breathes in time */
export const waveY = (x: number, t: number, amp: number, hz = 0.5, lambda = LAMBDA_CM) =>
  amp * field(x, lambda) * Math.cos(2 * Math.PI * hz * t);

// ---------- camera path (cubic Hermite, finite-difference tangents: hits every key, C1) ----------
export function fixKeyTimes(keys: CamKey[], minGap = 0.25): CamKey[] {
  const out: CamKey[] = [];
  keys.forEach((k, i) => {
    const t = i === 0 ? k.t : Math.max(k.t, out[i - 1].t + minGap);
    out.push({ ...k, t });
  });
  return out;
}
function hermite(ts: number[], vs: number[], t: number): number {
  const n = ts.length;
  if (t <= ts[0]) return vs[0];
  if (t >= ts[n - 1]) return vs[n - 1];
  let i = 0;
  while (i < n - 2 && t > ts[i + 1]) i++;
  const h = ts[i + 1] - ts[i];
  const u = (t - ts[i]) / h;
  const m = (k: number) => (k <= 0 || k >= n - 1 ? 0 : (vs[k + 1] - vs[k - 1]) / (ts[k + 1] - ts[k - 1]));
  const m0 = m(i) * h, m1 = m(i + 1) * h;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * vs[i] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * vs[i + 1] + (u3 - u2) * m1;
}
export function sampleCam(keys: CamKey[], t: number): CamSample {
  const ts = keys.map((k) => k.t);
  const c = (get: (k: CamKey) => number) => hermite(ts, keys.map(get), t);
  return {
    pos: [c((k) => k.pos[0]), c((k) => k.pos[1]), c((k) => k.pos[2])],
    look: [c((k) => k.look[0]), c((k) => k.look[1]), c((k) => k.look[2])],
    fov: c((k) => k.fov),
  };
}

// ---------- spinning bar that settles to a rest angle ----------
export function settleAngle(raw: number, settle: number): number {
  const target = Math.round(raw / (2 * Math.PI)) * 2 * Math.PI;
  return raw + (target - raw) * settle;
}

// ---------- timing ----------
export const markOf = (times: number[], i: number, fallback: number) =>
  Number.isFinite(times[i]) ? times[i] : fallback;

export function estimateTimes(sentences: string[], wps = 2.7, gap = 0.3, lead = 0.45) {
  const sentenceTimes: number[] = [];
  const sentenceEnds: number[] = [];
  let t = lead;
  for (const s of sentences) {
    const words = s.trim().split(/\s+/).length;
    sentenceTimes.push(+t.toFixed(3));
    t += words / wps;
    sentenceEnds.push(+t.toFixed(3));
    t += gap;
  }
  return { sentenceTimes, sentenceEnds, durationSec: +(sentenceEnds[sentenceEnds.length - 1] + 1.8).toFixed(3) };
}

// ---------- captions (hand-chunked from sentence times, no Whisper needed) ----------
export function chunkCaptions(sentence: string, start: number, end: number, maxWords = 4): Chunk[] {
  const raw = sentence.trim().split(/\s+/);
  const tokens: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (/^[\d.,]+$/.test(raw[i]) && i + 1 < raw.length && /^(cm|GHz|MHz|km)/i.test(raw[i + 1])) {
      tokens.push(raw[i] + " " + raw[i + 1]);
      i++;
    } else tokens.push(raw[i]);
  }
  const groups: string[][] = [];
  let cur: string[] = [];
  for (const tk of tokens) {
    cur.push(tk);
    if (cur.length >= maxWords || /[,.:;?!]$/.test(tk)) { groups.push(cur); cur = []; }
  }
  if (cur.length) groups.push(cur);
  const weights = groups.map((g) => g.join(" ").length + 2);
  const total = weights.reduce((a, b) => a + b, 0);
  let t = start;
  return groups.map((g, i) => {
    const d = ((end - start) * weights[i]) / total;
    const c = { text: g.join(" ").replace(/[.,:;]$/, ""), from: t, to: t + d };
    t += d;
    return c;
  });
}
