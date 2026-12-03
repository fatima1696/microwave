#!/usr/bin/env python3
"""Generate the sound effects and the music bed. No dependencies.
   python scripts/make_lightspeed_sfx.py public     -> public/sfx/*.wav, public/music/bed.wav
"""
import array, math, os, random, sys, wave

SR = 44100
TAU = 2 * math.pi


def write(path, samples, peak=0.85):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    m = max(1e-9, max(abs(s) for s in samples))
    k = peak / m
    data = array.array("h", (int(max(-1.0, min(1.0, s * k)) * 32767) for s in samples))
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


def hum():  # 4 s, loops cleanly (integer cycles of 100 Hz and 50 Hz)
    n = 4 * SR
    out = []
    for i in range(n):
        t = i / SR
        am = 0.8 + 0.2 * math.sin(TAU * 50 * t)
        out.append(am * (0.5 * math.sin(TAU * 100 * t) + 0.25 * math.sin(TAU * 200 * t) + 0.12 * math.sin(TAU * 300 * t)))
    return out


def ding():
    n = int(1.3 * SR)
    return [math.sin(TAU * 2349 * (i / SR)) * math.exp(-(i / SR) * 4.5)
            + 0.4 * math.sin(TAU * 3520 * (i / SR)) * math.exp(-(i / SR) * 7) for i in range(n)]


def tick():
    rnd = random.Random(3)
    n = int(0.12 * SR)
    return [math.sin(TAU * 1900 * (i / SR)) * math.exp(-(i / SR) * 55) + 0.3 * (rnd.random() * 2 - 1) * math.exp(-(i / SR) * 120)
            for i in range(n)]


def whoosh():
    rnd = random.Random(7)
    dur = 1.0
    n = int(dur * SR)
    y, out = 0.0, []
    for i in range(n):
        p = i / n
        alpha = 0.03 + 0.35 * math.sin(math.pi * p) ** 2
        y += alpha * ((rnd.random() * 2 - 1) - y)
        out.append(y * math.sin(math.pi * p) ** 1.5)
    return out


def reveal():
    notes = [(1046.5, 0.0), (1318.5, 0.09), (1568.0, 0.18), (2093.0, 0.27)]
    n = int(1.4 * SR)
    out = [0.0] * n
    for f, off in notes:
        s0 = int(off * SR)
        for i in range(n - s0):
            t = i / SR
            out[s0 + i] += math.sin(TAU * f * t) * math.exp(-t * 4.0) * 0.5
    return out


def beam():  # riser then a bright tail
    dur = 1.4
    n = int(dur * SR)
    ph, out = 0.0, []
    for i in range(n):
        p = i / n
        f = 300 + 2200 * p ** 2
        ph += TAU * f / SR
        env = p ** 1.5 if p < 0.85 else (1 - (p - 0.85) / 0.15) * 0.85 ** 1.5
        out.append(math.sin(ph) * env + 0.3 * math.sin(2 * ph) * env)
    return out


def bed():  # 16 s pad + soft pluck arpeggio, loops cleanly (integer cycles of every pad tone)
    n = 16 * SR
    chord = [110.0, 164.75, 220.0, 261.625, 329.625]  # all multiples of 1/16 Hz
    arp = [440.0, 523.25, 659.25, 783.99, 659.25, 523.25, 587.33, 523.25]
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        lfo = 0.75 + 0.25 * math.sin(TAU * 0.125 * t)
        v = 0.0
        for j, f in enumerate(chord):
            v += math.sin(TAU * f * t) * (0.22 - 0.02 * j)
            v += math.sin(TAU * (f + 0.25) * t) * 0.08  # slow beating = warmth
        out[i] = v * lfo
    for step in range(32):
        f = arp[step % len(arp)]
        s0 = int(step * 0.5 * SR)
        for i in range(min(int(0.5 * SR), n - s0)):
            t = i / SR
            out[s0 + i] += math.sin(TAU * f * t) * math.exp(-t * 7) * 0.16
    return out


if __name__ == "__main__":
    root = sys.argv[1] if len(sys.argv) > 1 else "public"
    for name, fn in [("hum", hum), ("ding", ding), ("tick", tick), ("whoosh", whoosh), ("reveal", reveal), ("beam", beam)]:
        write(f"{root}/sfx/{name}.wav", fn())
        print("wrote", f"{root}/sfx/{name}.wav")
    write(f"{root}/music/bed.wav", bed(), peak=0.8)
    print("wrote", f"{root}/music/bed.wav")
