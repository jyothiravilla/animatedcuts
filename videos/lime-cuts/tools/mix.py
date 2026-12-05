"""Build the ASMR sound track from the cue list (no music, no voice).
usage: python tools/mix.py assets/audio/events-short.json 26 assets/audio/mix-raw.wav
Then loudnorm with ffmpeg to -14 LUFS / -1.5 dBTP.
"""
import json, os, subprocess, sys
import numpy as np

SR = 48000
SFX = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "sfx")


def load(name):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", os.path.join(SFX, f"soundza_{name}.wav"), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"],
        capture_output=True, check=True).stdout
    a = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).copy()
    pk = np.abs(a).max()
    return a / pk * 0.89 if pk > 0 else a


def pitch(a, f):
    """resample-based pitch shift (also shortens the sound, like a smaller piece)."""
    if abs(f - 1) < 1e-3:
        return a
    n = int(len(a) / f)
    x = np.linspace(0, len(a) - 1, n)
    i = np.arange(len(a))
    return np.stack([np.interp(x, i, a[:, c]) for c in range(2)], 1).astype(np.float32)


def fade(a, ms_in=2, ms_out=40):
    a = a.copy()
    ni, no = int(SR * ms_in / 1000), int(SR * ms_out / 1000)
    if ni: a[:ni] *= np.linspace(0, 1, ni)[:, None]
    if no: a[-no:] *= np.linspace(1, 0, no)[:, None]
    return a


def main(ev_path, dur, out):
    d = json.load(open(ev_path))
    buf = np.zeros((int(SR * (dur + 1)), 2), np.float32)
    slices = [load("apple_cut_1"), load("apple_cut_2"), load("knife_slice_1"), load("knife_slice_2")]
    chop = load("chop")
    knife = load("knife_1")
    thud = load("wood_bowl_put")
    dice = load("dice_rolling_wood")
    sand = load("sand_pouring")
    rng = np.random.default_rng(7)

    def put(a, t, g, pan=0.0):
        i = int(t * SR)
        if i >= len(buf): return
        a = a[: len(buf) - i]
        l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        buf[i:i + len(a), 0] += a[:, 0] * g * l * 1.414
        buf[i:i + len(a), 1] += a[:, 1] * g * r * 1.414

    for e in d["events"]:
        t = e["t"]
        if e["type"] == "thud":
            put(pitch(thud, e["pitch"]), t - 0.01, 0.8 * e["gain"])
        elif e["type"] == "slice":
            n = e["n"]
            p = e["pitch"] * (1 + rng.uniform(-0.03, 0.03))
            g = e["gain"]
            pan = rng.uniform(-0.25, 0.25)
            # crisp vegetable crunch + blade swish, then the board knock at contact
            crunch = slices[n % 2]
            put(fade(pitch(crunch, p)), t - 0.06, 0.75 * g, pan)
            put(fade(pitch(slices[2 + (n % 2)], p * 1.05)), t - 0.09, 0.28 * g, pan)
            put(fade(pitch(chop, 1.0 + 0.05 * e["round"])), t, 0.55 * g, pan)
            for L in range(1, e.get("layers", 1)):
                put(fade(pitch(slices[(n + L) % 2], p * (1.08 + 0.05 * L))), t + 0.018 * L, 0.35 * g, -pan)
        elif e["type"] == "collapse":
            fine = e["fine"]
            cg = e.get("gain", 1)
            seg = int(SR * 1.5)
            s = fade(sand[:seg], 30, 600)
            put(dice, t, 0.9 * (1 - 0.6 * fine) * cg)
            if fine > 0:
                put(s, t + 0.02, 0.8 * fine * cg)
                put(pitch(dice, 1.25), t + 0.08, 0.35 * fine * cg, 0.2)
    # finale: a tiny settle sprinkle is already in the last collapse; trim and soft-limit
    buf = buf[: int(SR * dur)]
    pk = np.abs(buf).max()
    if pk > 0.95:
        buf *= 0.95 / pk
    buf[-int(SR * 0.05):] *= np.linspace(1, 0, int(SR * 0.05))[:, None]
    pcm = (np.clip(buf, -1, 1) * 32767).astype("<i2").tobytes()
    import wave
    with wave.open(out, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm)
    print("wrote", out, len(buf) / SR, "s")


if __name__ == "__main__":
    main(sys.argv[1], float(sys.argv[2]), sys.argv[3])
