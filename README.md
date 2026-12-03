# LightSpeed: speed of light with a microwave and a chocolate bar

Remotion + Three.js, 720x1280, 30 fps, about 42 s. Expressive narration, captions, sound effects and music are all built in.

## Add to your project

Copy these into the project root (same paths):

```
script.txt
src/lib/lightspeed.ts
src/lightspeed/LightSpeed.tsx
src/lightspeed/data.json              (placeholder timings; the narration step overwrites it)
scripts/tts-lightspeed.mjs
scripts/make_lightspeed_sfx.py
scripts/selftest-lightspeed.ts
github-workflows/render-lightspeed.yml  ->  copy by hand to .github/workflows/
```

Register it in `src/Root.tsx`:

```tsx
import { Composition } from "remotion";
import { lightSpeedConfig } from "./lightspeed/LightSpeed";
// inside <>...</>
<Composition {...lightSpeedConfig} />
```

The workflow renders `src/index.ts` (the file that calls `registerRoot(Root)`); change that path if yours differs.
Needs `resolveJsonModule: true` in tsconfig and these packages (same exact version for all `remotion` and `@remotion/*`):
`remotion`, `@remotion/three`, `@remotion/google-fonts`, `three`, `@react-three/fiber`.

## Narration (expressive)

* Each sentence is spoken separately with its own direction (excited hook, curious pause on "Only some spots melt", slow and amazed on "close to 300,000", awed on the last line), then mixed with timed pauses and levelled.
* Best quality: add repo secret `ELEVENLABS_API_KEY` (optional `ELEVEN_VOICE_ID`, and repo variable `ELEVEN_MODEL` = `eleven_v3` for audio-tag emotions; default is `eleven_multilingual_v2` with low stability and high style).
* No key: free `edge-tts` voice with per-sentence rate and pitch changes.
* Start times are measured from the real audio, so picture, captions and sound cues land exactly on each sentence.

## Run

GitHub > Actions > "Render LightSpeed video" > Run workflow. Do `frames: 0-150` first, listen, then run again with `frames` empty.
Locally: `python scripts/make_lightspeed_sfx.py public && node scripts/tts-lightspeed.mjs && npx remotion studio`.

## Story beats (sentence numbers are 1-based as in the script)

| Sentences | Picture |
|---|---|
| 1 | Oven with bar on the spinning turntable, title card |
| 2 | Bar hops up, turntable slides out, bar rests on a still dish |
| 3-4 | Door closes, microwaves ripple down, three spots melt |
| 5 | Standing wave appears: big beads are strong spots, small are weak |
| 6-8 | Brackets: 6 cm, 6 cm, then 12 cm over both |
| 9 | Oven turns round, the back label glows: 2.45 GHz |
| 10-12 | 12 cm x 2.45 GHz counts up to 294,000 km/s, light pulse flies by, real value shown |

Not rendered here: the 3D scenes were only type-reviewed by hand, so use the `0-150` test render for the first look.
