// Run: npx tsx scripts/selftest-lightspeed.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  antinodes, nodes, field, heat, speedKms, LAMBDA_CM, FREQ_HZ, C_TRUE_KMS,
  sampleCam, fixKeyTimes, settleAngle, estimateTimes, chunkCaptions, ramp, type CamKey,
} from "../src/lib/lightspeed";

const near = (a: number, b: number, tol: number, msg: string) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// 1. facts in the picture: strong spots 6 cm apart, wavelength 12 cm
const a = antinodes(-10, 10);
assert.deepEqual(a.map((x) => +x.toFixed(6)), [-6, 0, 6]);
near(a[1] - a[0], 6, 1e-9, "spot spacing");
near(a[1] - a[0], LAMBDA_CM / 2, 1e-9, "gap is half a wavelength");
near(2 * (a[1] - a[0]), 12, 1e-9, "full wavelength is 12 cm");
a.forEach((x) => near(heat(x), 1, 1e-9, "heat max at antinode"));
nodes(-10, 10).forEach((x) => near(field(x), 0, 1e-9, "field zero at node"));
assert.deepEqual(nodes(-10, 10).map((x) => +x.toFixed(6)), [-9, -3, 3, 9]);

// 2. c = wavelength x frequency ~ 300,000 km/s (within 2.5 % of the true value)
const c = speedKms(12, FREQ_HZ);
near(c, 294000, 1, "12 cm x 2.45 GHz");
assert.ok(Math.abs(c - C_TRUE_KMS) / C_TRUE_KMS < 0.025, "within 2.5 % of true c");

// 3. camera path hits every key and has continuous velocity
const keys = fixKeyTimes([
  { t: 0, pos: [0, 0, 80], look: [0, 0, 0], fov: 40 },
  { t: 3, pos: [10, 20, 60], look: [0, 4, 0], fov: 36 },
  { t: 3.1, pos: [0, 30, 50], look: [0, 4, 0], fov: 34 }, // too close, must be nudged
  { t: 9, pos: [0, 10, 90], look: [0, 8, 0], fov: 40 },
] as CamKey[]);
assert.ok(keys[2].t >= keys[1].t + 0.25 - 1e-9, "key times nudged");
keys.forEach((k) => {
  const s = sampleCam(keys, k.t);
  near(s.pos[0], k.pos[0], 1e-9, "hits key x"); near(s.pos[1], k.pos[1], 1e-9, "hits key y");
  near(s.fov, k.fov, 1e-9, "hits key fov");
});
const e = 1e-4;
for (const k of keys.slice(1, -1)) {
  const f = (t: number) => sampleCam(keys, t).pos[1];
  const vL = (f(k.t) - f(k.t - e)) / e, vR = (f(k.t + e) - f(k.t)) / e;
  near(vL, vR, 0.05, "continuous velocity");
}

// 4. bar settles to a multiple of 2 pi (rests aligned with the oven)
const st = settleAngle(12.2, 1);
near(Math.sin(st), 0, 1e-9, "rest angle sin"); near(Math.cos(st), 1, 1e-9, "rest angle cos");
near(settleAngle(5.5, 0), 5.5, 1e-12, "no settle = raw");

// 5. ramp
near(ramp(0, 1, 2), 0, 0, "ramp low"); near(ramp(3, 1, 2), 1, 0, "ramp high"); near(ramp(1.5, 1, 2), 0.5, 1e-9, "ramp mid");

// 6. timing + captions
const lines = fs.readFileSync("script.txt", "utf8").split(/\r?\n/).filter(Boolean);
assert.equal(lines.length, 12, "12 sentences");
const est = estimateTimes(lines);
for (let i = 1; i < lines.length; i++) assert.ok(est.sentenceTimes[i] > est.sentenceEnds[i - 1], "no overlap");
for (let i = 0; i < lines.length; i++) {
  const ch = chunkCaptions(lines[i], est.sentenceTimes[i], est.sentenceEnds[i]);
  near(ch[0].from, est.sentenceTimes[i], 1e-9, "chunks start at sentence");
  near(ch[ch.length - 1].to, est.sentenceEnds[i], 1e-9, "chunks end at sentence");
  ch.forEach((c, j) => { assert.ok(c.to > c.from); if (j) near(c.from, ch[j - 1].to, 1e-9, "contiguous"); });
}
const cc = chunkCaptions("The answer is close to 300,000 km per second.", 0, 3).map((c) => c.text);
assert.ok(cc.some((x) => x.includes("300,000 km")), "number stays with unit: " + cc.join("|"));

// 7. data file is consistent with the script
const data = JSON.parse(fs.readFileSync("src/lightspeed/data.json", "utf8"));
assert.equal(data.sentences.length, 12);
assert.equal(data.sentenceTimes.length, 12);
for (let i = 1; i < 12; i++) assert.ok(data.sentenceTimes[i] > data.sentenceTimes[i - 1], "times increase");
assert.ok(data.durationSec > data.sentenceEnds[11]);

console.log("lightspeed selftest: all checks passed");
