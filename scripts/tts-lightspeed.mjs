// Expressive narration, one sentence at a time, so every sentence has its own delivery
// and its exact start time is MEASURED (no Whisper re-timing needed).
//
//   node scripts/tts-lightspeed.mjs [script.txt] [src/lightspeed/data.json]
//
// Engine: ElevenLabs when ELEVENLABS_API_KEY is set (best), otherwise free edge-tts (pip install edge-tts).
// Env: ELEVEN_VOICE_ID, ELEVEN_MODEL (eleven_multilingual_v2 | eleven_v3), EDGE_VOICE, TTS=edge to force edge.
// Writes: public/voice.mp3 and the timing JSON used by src/lightspeed/LightSpeed.tsx.
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const scriptPath = process.argv[2] ?? "script.txt";
const outJson = process.argv[3] ?? "src/lightspeed/data.json";
const TMP = "tmp/vo";
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync("public", { recursive: true });

const sentences = fs.readFileSync(scriptPath, "utf8").split(/\r?\n/)
  .map((l) => l.replace(/^\s*\d+[.)]\s*/, "").trim()).filter(Boolean);

// Per-sentence direction. tag = ElevenLabs v3 audio tag; rate/pitch/vol = edge-tts prosody; gap = pause AFTER the line (s).
const DELIVERY = [
  { tag: "[excited]",    rate: "+8%", pitch: "+4Hz", vol: "+6%", gap: 0.40 }, // hook
  { tag: "[curious]",    rate: "+4%", pitch: "+2Hz", vol: "+0%", gap: 0.25 }, // take out the plate
  { tag: "",             rate: "+6%", pitch: "+0Hz", vol: "+0%", gap: 0.25 }, // heat it
  { tag: "[curious]",    rate: "-6%", pitch: "+3Hz", vol: "+0%", gap: 0.35 }, // only some spots melt
  { tag: "[thoughtful]", rate: "+0%", pitch: "+0Hz", vol: "+0%", gap: 0.30 }, // microwaves are waves
  { tag: "[excited]",    rate: "+2%", pitch: "+3Hz", vol: "+4%", gap: 0.25 }, // 6 cm apart
  { tag: "",             rate: "-4%", pitch: "+2Hz", vol: "+4%", gap: 0.25 }, // half a wavelength
  { tag: "[excited]",    rate: "+2%", pitch: "+4Hz", vol: "+6%", gap: 0.30 }, // 12 cm
  { tag: "",             rate: "+2%", pitch: "+0Hz", vol: "+0%", gap: 0.30 }, // 2.45 GHz
  { tag: "[slowly]",     rate: "-8%", pitch: "-2Hz", vol: "+0%", gap: 0.30 }, // multiply
  { tag: "[amazed]",     rate: "-4%", pitch: "+4Hz", vol: "+8%", gap: 0.40 }, // close to 300,000
  { tag: "[in awe]",     rate: "-8%", pitch: "+2Hz", vol: "+8%", gap: 0.00 }, // that is the speed of light
];
const dl = (i) => DELIVERY[i] ?? { tag: "", rate: "+4%", pitch: "+0Hz", vol: "+0%", gap: 0.3 };

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", ...opts });
  if (r.status !== 0) throw new Error(`${cmd} failed (${r.status}): ${r.stderr ?? ""}`);
  return r.stdout;
};

async function eleven(text, i, file) {
  const key = process.env.ELEVENLABS_API_KEY;
  const voice = process.env.ELEVEN_VOICE_ID || "pNInz6obpgDQGcFmaJgB";
  const model = process.env.ELEVEN_MODEL || "eleven_multilingual_v2";
  const v3 = model.startsWith("eleven_v3");
  const body = {
    text: (v3 && dl(i).tag ? dl(i).tag + " " : "") + text,
    model_id: model,
    voice_settings: v3
      ? { stability: 0.0, similarity_boost: 0.8, use_speaker_boost: true }
      : { stability: 0.28, similarity_boost: 0.8, style: 0.65, use_speaker_boost: true, speed: 1.05 },
  };
  if (!v3) { // neighbouring lines give the model context so the prosody flows between sentences
    if (i > 0) body.previous_text = sentences[i - 1];
    if (i < sentences.length - 1) body.next_text = sentences[i + 1];
  }
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 300)}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

function edge(text, i, file) {
  const d = dl(i);
  run("edge-tts", [
    "--voice", process.env.EDGE_VOICE || "en-US-AndrewNeural",
    `--rate=${d.rate}`, `--pitch=${d.pitch}`, `--volume=${d.vol}`,
    "--text", text, "--write-media", file,
  ], { stdio: ["ignore", "pipe", "pipe"] });
}

async function synth(engine) {
  for (let i = 0; i < sentences.length; i++) {
    const raw = `${TMP}/s${String(i).padStart(2, "0")}.mp3`;
    if (engine === "elevenlabs") await eleven(sentences[i], i, raw);
    else edge(sentences[i], i, raw);
    console.log(`[${engine}] ${i + 1}/${sentences.length} ${sentences[i]}`);
  }
}

let engine = process.env.ELEVENLABS_API_KEY && process.env.TTS !== "edge" ? "elevenlabs" : "edge";
try {
  await synth(engine);
} catch (e) {
  if (engine === "elevenlabs") {
    console.warn("ElevenLabs failed, using edge-tts for the WHOLE video so the voice stays consistent:", e.message);
    engine = "edge";
    await synth(engine);
  } else throw e;
}

// trim leading/trailing silence, make stereo wav, measure duration
const files = [], durs = [];
for (let i = 0; i < sentences.length; i++) {
  const id = String(i).padStart(2, "0");
  const wav = `${TMP}/s${id}.wav`;
  run("ffmpeg", ["-y", "-i", `${TMP}/s${id}.mp3`, "-af",
    "silenceremove=start_periods=1:start_silence=0.02:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB,areverse",
    "-ar", "44100", "-ac", "2", wav]);
  const dur = parseFloat(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", wav]));
  if (!(dur > 0.3)) throw new Error(`sentence ${i} is empty or too short (${dur}s)`);
  files.push(wav); durs.push(dur);
}

// timeline
const LEAD = 0.45;
let t = LEAD;
const sentenceTimes = [], sentenceEnds = [];
durs.forEach((d, i) => {
  sentenceTimes.push(+t.toFixed(3));
  t += d;
  sentenceEnds.push(+t.toFixed(3));
  t += dl(i).gap;
});
const durationSec = +(sentenceEnds[sentenceEnds.length - 1] + 1.8).toFixed(3);

// mix with delays, level it
const inputs = files.flatMap((f) => ["-i", f]);
const delays = sentenceTimes.map((s, i) => `[${i}]adelay=${Math.round(s * 1000)}|${Math.round(s * 1000)}[a${i}]`).join(";");
const mixIn = sentenceTimes.map((_, i) => `[a${i}]`).join("");
const filter = `${delays};${mixIn}amix=inputs=${files.length}:normalize=0:dropout_transition=0,loudnorm=I=-15:TP=-1.5:LRA=9,apad=whole_dur=${durationSec}[out]`;
run("ffmpeg", ["-y", ...inputs, "-filter_complex", filter, "-map", "[out]", "-t", String(durationSec), "-ar", "44100", "-b:a", "192k", "public/voice.mp3"]);

fs.mkdirSync(outJson.split("/").slice(0, -1).join("/") || ".", { recursive: true });
fs.writeFileSync(outJson, JSON.stringify({ engine, sentences, sentenceTimes, sentenceEnds, durationSec }, null, 2) + "\n");
console.log(`done: engine=${engine}, ${durationSec}s, wrote public/voice.mp3 and ${outJson}`);
