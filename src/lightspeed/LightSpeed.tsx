// "Measure the speed of light with a microwave and a chocolate bar"
// One persistent 3D world driven only by t = frame / fps. Every beat is anchored to
// sentence start times in data.json (written by scripts/tts-lightspeed.mjs), so
// re-timing the narration moves the whole picture.
// Units: 1 scene unit = 1 cm, y up, floor of the oven is y = 0, front faces +z.
import React, { useLayoutEffect, useMemo } from "react";
import {
  AbsoluteFill, Audio, Sequence, random, spring, staticFile, useCurrentFrame, useVideoConfig,
} from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { loadFont as loadAnton } from "@remotion/google-fonts/Anton";
import { loadFont as loadJost } from "@remotion/google-fonts/Jost";
import script from "./data.json";
import {
  CamKey, antinodes, chunkCaptions, clamp01, field, fixKeyTimes, fract, markOf, ramp,
  sampleCam, settleAngle, speedKms, waveY, C_TRUE_KMS, FREQ_HZ, LAMBDA_CM,
} from "../lib/lightspeed";

const { fontFamily: ANTON } = loadAnton("normal", { weights: ["400"], subsets: ["latin"] });
const { fontFamily: JOST } = loadJost("normal", { weights: ["500", "700"], subsets: ["latin"] });

// ------------------------------------------------------------------ constants
const W = 28, D = 22, H = 16, T = 1;            // oven interior width/depth/height, wall thickness
const WY = 8;                                    // wave centre height
const SPOTS = antinodes(-10, 10);                // [-6, 0, 6] strong spots on the 20 cm bar
const C = { gold: "#ffd24a", cyan: "#5ae0ff", pink: "#ff6bd6", ink: "#0b0e1a" };
const ST = script.sentenceTimes as number[];
const EN = script.sentenceEnds as number[];
const S = (i: number) => markOf(ST, i, i * 3.2);
export const LIGHTSPEED_FPS = 30;
export const LIGHTSPEED_DURATION = Math.ceil((script.durationSec as number) * LIGHTSPEED_FPS);
const CHUNKS = (script.sentences as string[]).flatMap((s, i) => chunkCaptions(s, S(i), EN[i] ?? S(i) + 3));
const CYAN = new THREE.Color(C.cyan), PINK = new THREE.Color(C.pink);
const waveColor = (f: number) => CYAN.clone().lerp(PINK, Math.abs(f));
const WAVE_XS = Array.from({ length: 61 }, (_, i) => -13.5 + i * 0.45);

// ------------------------------------------------------------------ camera
const CameraRig: React.FC<{ pos: [number, number, number]; look: [number, number, number]; fov: number }> = ({ pos, look, fov }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    camera.position.set(pos[0], pos[1], pos[2]);
    camera.fov = fov;
    camera.lookAt(look[0], look[1], look[2]);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    invalidate();
  }, [camera, invalidate, pos, look, fov]);
  return null;
};

// ------------------------------------------------------------------ 3D pieces
const makeLabelTexture = () => {
  const c = document.createElement("canvas");
  c.width = 640; c.height = 400;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ebe7d8"; g.fillRect(0, 0, 640, 400);
  g.strokeStyle = "#1a1a1a"; g.lineWidth = 10; g.strokeRect(14, 14, 612, 372);
  g.fillStyle = "#1a1a1a"; g.textAlign = "center";
  g.font = "bold 46px Arial, Helvetica, sans-serif"; g.fillText("MICROWAVE OVEN", 320, 84);
  g.font = "28px Arial, Helvetica, sans-serif"; g.fillText("230 V ~ 50 Hz     1100 W", 320, 128);
  g.fillStyle = "#555"; g.font = "bold 30px Arial, Helvetica, sans-serif"; g.fillText("MICROWAVE FREQUENCY", 320, 196);
  g.fillStyle = "#c4161c"; g.font = "bold 128px Arial, Helvetica, sans-serif"; g.fillText("2.45 GHz", 320, 316);
  const tex = new THREE.CanvasTexture(c);
  (tex as any).colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
};

const Shell: React.FC<{ doorOpen: number; labelGlow: number; t: number }> = ({ doorOpen, labelGlow, t }) => {
  const tex = useMemo(() => makeLabelTexture(), []);
  const fw = W + 2 * T;
  const glass = { color: "#9fb4c8", transparent: true, opacity: 0.2, depthWrite: false } as const;
  return (
    <group>
      <mesh position={[0, -T / 2, 0]}><boxGeometry args={[fw, T, D]} /><meshStandardMaterial color="#1f2430" roughness={0.6} /></mesh>
      <mesh position={[0, H / 2, -D / 2 - T / 2]}><boxGeometry args={[fw, H, T]} /><meshStandardMaterial color="#b9bfca" metalness={0.5} roughness={0.35} /></mesh>
      <mesh position={[-(W / 2 + T / 2), H / 2, 0]}><boxGeometry args={[T, H, D]} /><meshStandardMaterial {...glass} /></mesh>
      <mesh position={[W / 2 + T / 2, H / 2, 0]}><boxGeometry args={[T, H, D]} /><meshStandardMaterial {...glass} /></mesh>
      <mesh position={[0, H + T / 2, 0]}><boxGeometry args={[fw, T, D]} /><meshStandardMaterial {...glass} opacity={0.14} /></mesh>
      {/* back label with the frequency */}
      <mesh position={[0, 9, -D / 2 - T - 0.03]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[16, 10]} /><meshBasicMaterial map={tex} />
      </mesh>
      <mesh position={[0, 9, -D / 2 - T - 0.015]} rotation={[0, Math.PI, 0]} visible={labelGlow > 0.01}>
        <planeGeometry args={[17.6, 11.6]} />
        <meshBasicMaterial color={C.gold} transparent opacity={labelGlow * (0.65 + 0.35 * Math.sin(t * 7))} depthWrite={false} />
      </mesh>
      {/* door, hinged on the left front edge */}
      <group position={[-(W / 2 + T), 0, D / 2 + 0.5]} rotation={[0, -doorOpen * 1.75, 0]}>
        <mesh position={[fw / 2, H / 2, 0]}><boxGeometry args={[fw, H, 0.3]} /><meshStandardMaterial color="#4b6a8a" transparent opacity={0.14} depthWrite={false} /></mesh>
        {[[fw / 2, H - 0.6, fw, 1.2], [fw / 2, 0.6, fw, 1.2], [0.6, H / 2, 1.2, H], [fw - 0.6, H / 2, 1.2, H]].map(([x, y, w, h], i) => (
          <mesh key={i} position={[x, y, 0]}><boxGeometry args={[w, h, 0.9]} /><meshStandardMaterial color="#20242e" roughness={0.5} /></mesh>
        ))}
        <mesh position={[fw - 2.2, H / 2, 0.9]}><boxGeometry args={[0.7, 7, 1.2]} /><meshStandardMaterial color="#c8ccd6" metalness={0.7} roughness={0.25} /></mesh>
      </group>
    </group>
  );
};

/** flat measuring bracket drawn on top of the bar; grows with prog (0..1) */
const Dim: React.FC<{ x0: number; x1: number; y: number; z: number; prog: number; color: string }> = ({ x0, x1, y, z, prog, color }) => {
  if (prog <= 0.001) return null;
  const th = 0.22, len = (x1 - x0) * prog, full = prog > 0.98;
  const guide = (x: number) => (
    <mesh position={[x, y, z / 2]}><boxGeometry args={[0.1, 0.06, z]} /><meshBasicMaterial color={color} transparent opacity={0.8} /></mesh>
  );
  return (
    <group>
      <mesh position={[x0 + len / 2, y, z]}><boxGeometry args={[Math.abs(len), th, th]} /><meshBasicMaterial color={color} /></mesh>
      <mesh position={[x0, y, z]}><boxGeometry args={[th, th * 3, th * 3]} /><meshBasicMaterial color={color} /></mesh>
      {full && <mesh position={[x1, y, z]}><boxGeometry args={[th, th * 3, th * 3]} /><meshBasicMaterial color={color} /></mesh>}
      {guide(x0)}
      {full && guide(x1)}
    </group>
  );
};

// ------------------------------------------------------------------ world
const World: React.FC<{ t: number }> = ({ t }) => {
  const [s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(S);
  const dur = script.durationSec as number;

  // camera path anchored to sentences (portrait frame: width is the constraint, so distances are large)
  const keys: CamKey[] = useMemo(() => fixKeyTimes([
    { t: 0, pos: [22, 30, 80], look: [0, 5, 0], fov: 40 },
    { t: s1, pos: [-8, 46, 70], look: [0, 6, 0], fov: 40 },
    { t: s2, pos: [0, 32, 72], look: [0, 4, 0], fov: 40 },
    { t: s4, pos: [0, 26, 68], look: [0, 5, 0], fov: 40 },
    { t: s5, pos: [0, 54, 44], look: [0, 2, 2], fov: 40 },
    { t: s7 + 1, pos: [0, 50, 50], look: [0, 2, 3], fov: 40 },
    { t: s8, pos: [0, 16, 84], look: [0, 9, 0], fov: 40 },
    { t: s9 + 1, pos: [0, 14, 70], look: [0, 9, 0], fov: 38 },
    { t: s10, pos: [0, 24, 92], look: [0, 8, 0], fov: 40 },
    { t: dur, pos: [22, 30, 80], look: [0, 5, 0], fov: 40 },
  ]), [s1, s2, s4, s5, s7, s8, s9, s10, dur]);
  const cam = sampleCam(keys, t);

  // beat 1: turntable out (bar hops up, plate slides away, bar settles on a still dish)
  const plateX = 40 * ramp(t, s1 + 0.8, s1 + 1.8);
  const hop = 5 * ramp(t, s1, s1 + 0.7) * (1 - ramp(t, s1 + 1.1, s1 + 1.9));
  const barY = 1.73 - 0.63 * ramp(t, s1 + 1.1, s1 + 1.9) + hop;
  const barAngle = settleAngle(1.6 * Math.min(t, s1 + 0.5), ramp(t, s1 + 0.5, s1 + 1.4));
  // beat 2: door closes, magnetron on, spots melt
  const doorOpen = Math.max(1 - ramp(t, s2, s2 + 0.6), ramp(t, s4 - 0.7, s4 - 0.1));
  const heatOn = ramp(t, s2 + 0.3, s2 + 0.9) * (1 - ramp(t, s4 - 1.2, s4 - 0.8));
  const flick = 0.85 + 0.15 * Math.sin(t * 14);
  const melt = SPOTS.map((_, i) => ramp(t, s2 + 0.6 * (s3 - s2) + 0.15 * i, s3 + 0.9 + 0.15 * i));
  const hl = ramp(t, s5 - 0.2, s5 + 0.4) * (0.5 + 0.5 * Math.sin(t * 6));
  // beat 3: standing wave, brackets
  const waveGrow = ramp(t, s4, s4 + 1.2);
  const waveFade = waveGrow * (1 - ramp(t, s8 - 0.4, s8 + 0.3));
  const stem = ramp(t, s5 - 0.3, s5 + 0.5) * (1 - ramp(t, s8 - 0.4, s8 + 0.3));
  const bf = 1 - ramp(t, s8 - 0.6, s8 - 0.1);
  // beat 4: spin the oven to show the label, then back, then fire a light pulse
  const rotY = Math.PI * ramp(t, s8 - 0.5, s8 + 0.8) - Math.PI * ramp(t, s10 - 0.1, s10 + 1.0);
  const labelGlow = ramp(t, s8 + 0.5, s8 + 1.1) * (1 - ramp(t, s9 + 1.0, s9 + 1.6));
  const beamOn = ramp(t, s10 + 0.2, s10 + 0.5);
  const u0 = (t - s10 - 0.3) / 1.1;

  return (
    <>
      <CameraRig pos={cam.pos} look={cam.look} fov={cam.fov} />
      <ambientLight intensity={1.1} />
      <directionalLight position={[25, 50, 40]} intensity={2.0} />
      <directionalLight position={[-30, 20, -20]} intensity={0.6} color="#8aa6ff" />
      <pointLight position={[0, 10, 4]} color="#ffb04a" intensity={heatOn * flick * 2.2} decay={0} />

      {/* countertop */}
      <mesh position={[0, -T - 0.5, 0]}><boxGeometry args={[110, 1, 70]} /><meshStandardMaterial color="#262b45" roughness={0.8} /></mesh>

      <group rotation={[0, rotY, 0]}>
        <Shell doorOpen={doorOpen} labelGlow={labelGlow} t={t} />

        {/* still dish under the bar */}
        <mesh position={[0, 0.2, 0]}><cylinderGeometry args={[10, 10, 0.4, 48]} /><meshStandardMaterial color="#f2efe6" roughness={0.4} /></mesh>

        {/* spinning glass turntable */}
        <group position={[plateX, 0.78, 0]} rotation={[0, 1.6 * t, 0]} visible={plateX < 39}>
          <mesh><cylinderGeometry args={[12.5, 12.5, 0.5, 48]} /><meshStandardMaterial color="#9fd6e8" transparent opacity={0.5} roughness={0.1} depthWrite={false} /></mesh>
          {[0, 1, 2].map((k) => (
            <mesh key={k} position={[0, 0.28, 0]} rotation={[0, (k * Math.PI) / 3, 0]}><boxGeometry args={[23, 0.05, 0.5]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.7} /></mesh>
          ))}
        </group>

        {/* chocolate bar */}
        <group position={[0, barY, 0]} rotation={[0, barAngle, 0]}>
          <mesh><boxGeometry args={[20, 1.4, 8]} /><meshStandardMaterial color="#4b2a17" roughness={0.38} metalness={0.05} /></mesh>
          {[-9, -3, 3, 9].map((x) => (
            <mesh key={x} position={[x, 0.72, 0]}><boxGeometry args={[0.3, 0.05, 8]} /><meshStandardMaterial color="#2a140a" /></mesh>
          ))}
          {SPOTS.map((x, i) => (
            <mesh key={x} position={[x, 0.74, 0]} scale={[Math.max(melt[i], 0.001), 1, Math.max(melt[i], 0.001)]} visible={melt[i] > 0.01}>
              <cylinderGeometry args={[2.3, 2.3, 0.06, 32]} />
              <meshStandardMaterial color="#d98a2b" emissive="#ff8a1f" emissiveIntensity={0.35 + 0.6 * hl} roughness={0.15} />
            </mesh>
          ))}
        </group>

        {/* microwaves flowing while heating */}
        {heatOn > 0.01 && [0, 1, 2, 3].map((k) => {
          const u = fract((t - s2) * 0.55 + k / 4), r = 3 + 9 * u;
          return (
            <mesh key={k} position={[0, H - 1 - 11 * u, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[r, r, r]}>
              <torusGeometry args={[1, 0.025, 6, 64]} />
              <meshBasicMaterial color={C.gold} transparent opacity={heatOn * 0.55 * (1 - u)} depthWrite={false} />
            </mesh>
          );
        })}

        {/* standing wave over the bar: big pink beads = strong spots, small cyan = weak spots */}
        {waveFade > 0.01 && (
          <group>
            <mesh position={[0, WY, 0]}><boxGeometry args={[27, 0.04, 0.04]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.3 * waveFade} /></mesh>
            {WAVE_XS.map((x, i) => {
              const f = field(x);
              const r = 0.28 * (0.6 + 1.4 * Math.pow(Math.abs(f), 6));
              return (
                <mesh key={i} position={[x, WY + waveY(x, t, 3.2 * waveGrow), 0]} scale={waveFade}>
                  <sphereGeometry args={[r, 10, 10]} />
                  <meshBasicMaterial color={waveColor(f)} />
                </mesh>
              );
            })}
            {SPOTS.map((x) => (
              <mesh key={x} position={[x, (1.9 + WY) / 2, 0]} visible={stem > 0.01}>
                <cylinderGeometry args={[0.1, 0.1, WY - 1.9, 8]} />
                <meshBasicMaterial color={C.pink} transparent opacity={0.35 * stem} depthWrite={false} />
              </mesh>
            ))}
          </group>
        )}

        {/* measuring brackets: half + half = one wavelength */}
        <Dim x0={-6} x1={0} y={1.95} z={6} prog={ramp(t, s5 + 0.3, s5 + 1.2) * bf} color={C.gold} />
        <Dim x0={0} x1={6} y={1.95} z={6} prog={ramp(t, s6 + 0.1, s6 + 0.9) * bf} color={C.gold} />
        <Dim x0={-6} x1={6} y={1.95} z={9.5} prog={ramp(t, s7 + 0.2, s7 + 1.1) * bf} color={C.pink} />
      </group>

      {/* light pulse: the speed we just measured */}
      {beamOn > 0.01 && Array.from({ length: 14 }, (_, k) => {
        const u = fract(u0 - k * 0.02);
        const sz = (1 - k / 14) * (k === 0 ? 1.5 : 1) * beamOn;
        return (
          <group key={k} position={[-45 + 90 * u, 9, 14]} scale={sz}>
            <mesh><sphereGeometry args={[0.9, 12, 12]} /><meshBasicMaterial color="#ffffff" /></mesh>
            <mesh scale={2.4}><sphereGeometry args={[0.9, 12, 12]} /><meshBasicMaterial color={C.gold} transparent opacity={0.25} depthWrite={false} /></mesh>
          </group>
        );
      })}
    </>
  );
};

// ------------------------------------------------------------------ DOM layers
const Backdrop: React.FC<{ t: number }> = ({ t }) => {
  const hue = 235 + 8 * Math.sin(t * 0.3);
  return (
    <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 38%, hsl(${hue},45%,22%) 0%, hsl(${hue + 20},50%,9%) 70%, #05060d 100%)` }}>
      {Array.from({ length: 16 }, (_, i) => {
        const x = random(`bx${i}`) * 100;
        const y = (((random(`by${i}`) * 100 - t * (1.5 + 2 * random(`bs${i}`))) % 100) + 100) % 100;
        const s = 40 + 120 * random(`bz${i}`);
        return <div key={i} style={{ position: "absolute", left: `${x}%`, top: `${y}%`, width: s, height: s, borderRadius: "50%", background: i % 2 ? C.cyan : C.pink, opacity: 0.04 + 0.05 * random(`bo${i}`), filter: "blur(18px)" }} />;
      })}
    </AbsoluteFill>
  );
};

const Pop: React.FC<{ from: number; to: number; y: number; children: React.ReactNode }> = ({ from, to, y, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  if (t < from || t > to) return null;
  const a = spring({ frame: frame - from * fps, fps, config: { damping: 11, stiffness: 150, mass: 0.7 } });
  const out = 1 - clamp01((t - (to - 0.25)) / 0.25);
  return (
    <div style={{ position: "absolute", left: "50%", top: `${y * 100}%`, transform: `translate(-50%,-50%) scale(${0.6 + 0.4 * a})`, opacity: Math.min(1, a * 1.2) * out, textAlign: "center" }}>
      {children}
    </div>
  );
};

const pill = (accent: string): React.CSSProperties => ({
  fontFamily: JOST, fontWeight: 700, fontSize: 40, color: "#fff", background: "rgba(10,14,30,0.78)",
  border: `3px solid ${accent}`, borderRadius: 999, padding: "14px 30px", whiteSpace: "nowrap", boxShadow: `0 0 30px ${accent}55`,
});

const Overlays: React.FC<{ t: number }> = ({ t }) => {
  const k = ramp(t, S(10) + 0.1, S(10) + 1.3);
  const end = script.durationSec as number;
  return (
    <>
      <Pop from={S(0)} to={S(1) - 0.1} y={0.13}>
        <div style={{ fontFamily: ANTON, fontSize: 96, color: "#fff", lineHeight: 1, letterSpacing: 2, WebkitTextStroke: `8px ${C.ink}`, paintOrder: "stroke fill" }}>SPEED OF LIGHT</div>
        <div style={{ fontFamily: JOST, fontWeight: 700, fontSize: 40, color: C.gold, marginTop: 10 }}>microwave + chocolate bar</div>
      </Pop>
      <Pop from={S(4) + 0.2} to={S(5) - 0.05} y={0.2}><div style={pill(C.pink)}>Standing wave</div></Pop>
      <Pop from={S(5) + 0.2} to={S(6) - 0.05} y={0.2}><div style={pill(C.gold)}>Hot spots 6 cm apart</div></Pop>
      <Pop from={S(6) + 0.1} to={S(7) - 0.05} y={0.2}><div style={pill(C.gold)}>Half a wavelength = 6 cm</div></Pop>
      <Pop from={S(7) + 0.1} to={S(8) - 0.3} y={0.2}><div style={pill(C.pink)}>Wavelength = 12 cm</div></Pop>
      <Pop from={S(8) + 0.9} to={S(9) - 0.05} y={0.2}><div style={pill(C.gold)}>Frequency = 2.45 GHz</div></Pop>
      <Pop from={S(9)} to={S(10) - 0.05} y={0.19}>
        <div style={{ fontFamily: JOST, fontWeight: 700, fontSize: 46, color: "#fff", textShadow: `0 4px 0 ${C.ink}` }}>wavelength × frequency</div>
        <div style={{ fontFamily: ANTON, fontSize: 76, color: C.gold, marginTop: 6, WebkitTextStroke: `7px ${C.ink}`, paintOrder: "stroke fill" }}>12 cm × 2.45 GHz</div>
      </Pop>
      <Pop from={S(10)} to={end} y={0.19}>
        <div style={{ fontFamily: ANTON, fontSize: 132, color: C.gold, lineHeight: 1, WebkitTextStroke: `9px ${C.ink}`, paintOrder: "stroke fill" }}>
          {Math.round(speedKms(LAMBDA_CM, FREQ_HZ) * k).toLocaleString("en-US")}
        </div>
        <div style={{ fontFamily: JOST, fontWeight: 700, fontSize: 44, color: "#fff", textShadow: `0 4px 0 ${C.ink}` }}>km per second</div>
        {t >= S(11) && (
          <div style={{ ...pill(C.cyan), marginTop: 18, display: "inline-block", fontSize: 36 }}>Real speed of light: {C_TRUE_KMS.toLocaleString("en-US")} km/s</div>
        )}
      </Pop>
    </>
  );
};

const Captions: React.FC<{ t: number }> = ({ t }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cur = CHUNKS.find((c) => t >= c.from && t < c.to);
  if (!cur) return null;
  const a = spring({ frame: frame - cur.from * fps, fps, config: { damping: 14, stiffness: 220, mass: 0.6 } });
  return (
    <div style={{ position: "absolute", left: 30, right: 30, top: "76%", textAlign: "center", transform: `scale(${0.85 + 0.15 * a})`, opacity: Math.min(1, a * 1.5) }}>
      <span style={{ fontFamily: ANTON, fontSize: 82, letterSpacing: 2, lineHeight: 1.1, textTransform: "uppercase", WebkitTextStroke: `12px ${C.ink}`, paintOrder: "stroke fill" }}>
        {cur.text.split(" ").map((w, i) => (
          <span key={i} style={{ color: /\d/.test(w) ? C.gold : "#fff" }}>{w}{" "}</span>
        ))}
      </span>
    </div>
  );
};

// ------------------------------------------------------------------ sound
const Cue: React.FC<{ file: string; at: number; dur: number; vol: number; loop?: boolean }> = ({ file, at, dur, vol, loop }) => {
  const { fps } = useVideoConfig();
  const frames = Math.max(1, Math.round(dur * fps));
  const fade = 0.3 * fps;
  return (
    <Sequence from={Math.round(at * fps)} durationInFrames={frames}>
      <Audio
        src={staticFile(`sfx/${file}`)}
        loop={loop}
        volume={loop ? (f: number) => Math.max(0, vol * Math.min(1, f / fade, (frames - f) / fade)) : vol}
      />
    </Sequence>
  );
};

const SoundTrack: React.FC = () => {
  const { fps, durationInFrames } = useVideoConfig();
  const s = (i: number) => S(i);
  return (
    <>
      <Audio src={staticFile("voice.mp3")} />
      <Audio
        src={staticFile("music/bed.wav")}
        loop
        loopVolumeCurveBehavior="extend"
        volume={(f: number) => 0.09 * Math.min(1, f / (1.5 * fps), (durationInFrames - f) / (2 * fps))}
      />
      <Cue file="whoosh.wav" at={s(1) + 0.75} dur={1.0} vol={0.45} />
      <Cue file="tick.wav" at={s(2) + 0.45} dur={0.3} vol={0.6} />
      <Cue file="hum.wav" at={s(2) + 0.5} dur={Math.max(1, s(4) - 1.0 - (s(2) + 0.5))} vol={0.2} loop />
      <Cue file="ding.wav" at={s(4) - 1.1} dur={1.3} vol={0.5} />
      <Cue file="tick.wav" at={s(5) + 0.5} dur={0.3} vol={0.6} />
      <Cue file="tick.wav" at={s(6) + 0.3} dur={0.3} vol={0.6} />
      <Cue file="tick.wav" at={s(7) + 0.4} dur={0.3} vol={0.6} />
      <Cue file="whoosh.wav" at={s(8) - 0.5} dur={1.0} vol={0.35} />
      <Cue file="reveal.wav" at={s(8) + 0.9} dur={1.4} vol={0.4} />
      <Cue file="beam.wav" at={s(10) + 0.1} dur={1.4} vol={0.5} />
      <Cue file="reveal.wav" at={s(11) + 0.1} dur={1.4} vol={0.5} />
    </>
  );
};

// ------------------------------------------------------------------ composition
export const LightSpeed: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  return (
    <AbsoluteFill>
      <Backdrop t={t} />
      <ThreeCanvas width={width} height={height} style={{ position: "absolute", inset: 0 }} camera={{ fov: 40, position: [22, 30, 80], near: 1, far: 500 }}>
        <World t={t} />
      </ThreeCanvas>
      <Overlays t={t} />
      <Captions t={t} />
      <SoundTrack />
    </AbsoluteFill>
  );
};

/** spread into <Composition {...lightSpeedConfig} /> in Root.tsx */
export const lightSpeedConfig = {
  id: "LightSpeed",
  component: LightSpeed,
  durationInFrames: LIGHTSPEED_DURATION,
  fps: LIGHTSPEED_FPS,
  width: 720,
  height: 1280,
};
