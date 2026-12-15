"""Optional offline rebuild of the Mandarin radio bank. See README for the voice pack.
The game ships fully mixed lines. No weights or Python runtime are needed to play.
"""
import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
import onnxruntime as ort
from misaki.zh import ZHG2P
from scipy import signal

parser = argparse.ArgumentParser()
parser.add_argument("model", type=Path, help="Kokoro-82M-v1.0-ONNX, INT8")
parser.add_argument("--ffmpeg", default="ffmpeg")
parser.add_argument("--only", nargs="+")
args = parser.parse_args()
base = Path(__file__).resolve().parents[1] / "assets"
dest = base / "radio"
dest.mkdir(exist_ok=True)
vocab = json.loads((args.model / "tokenizer.json").read_text())["model"]["vocab"]
zh = ZHG2P()
session = ort.InferenceSession(str(args.model / "model_quantized.onnx"), providers=["CPUExecutionProvider"])
rate = 24000
bank = json.loads((base / "radio.json").read_text())


def render(style, text, span):
    phonemes, _ = zh(text)
    # Colloquial neutral finals and third-tone sandhi in these short calls.
    phonemes = (phonemes.replace("i→tau↘", "i↗tau↘").replace("i→fə↘", "i↗fə↘")
                .replace("i→pwo→", "i↘pwo→").replace("i→ꭧɨ", "i↘ꭧɨ")
                .replace("ʨje→i→ŋ", "ʨje→i↘ŋ").replace("ni↓ ꭧɨ↓", "ni↗ ꭧɨ↓")
                .replace("tʰi↓ŋtʰi↓", "tʰi↗ŋtʰi↓")
                .replace(" lɤ", " lə").replace(" tɤ ", " tə ").replace("lai↗tɤ", "lai↗tə"))
    ids = [vocab[c] for c in phonemes if c in vocab]
    voicepath = args.model / (style + ".bin")
    if not voicepath.exists():
        voicepath = args.model / "voices" / (style + ".bin")
    ref = np.fromfile(voicepath, dtype="float32").reshape(-1, 1, 256)[len(ids)]
    # Small delivery and microphone differences, no performer reference or cloning.
    speed = {"zm_yunjian": .88, "zf_xiaobei": .93, "zf_xiaoni": .915}.get(style, 1.005) if key.startswith("h") else .94
    for _ in range(3):
        raw = session.run(None, {
            "input_ids": np.array([[0] + ids + [0]], dtype="int64"),
            "style": ref,
            "speed": np.array([speed], dtype="float32"),
        })[0].reshape(-1)
        i = np.flatnonzero(np.abs(raw) > .009)
        y = raw[max(i[0] - 960, 0): i[-1] + 1650]
        if len(y) <= span * rate or speed > 1.27:
            break
        speed *= min(1.29, len(y) / rate / span * 1.03)
    # Presence boost between 1 and 4 kHz, high-pass the cabin rumble.
    y = signal.sosfilt(signal.butter(3, [155, 6750], btype="bandpass", fs=rate, output="sos"), y)
    presence = signal.sosfilt(signal.butter(2, [1050, 4100], btype="bandpass", fs=rate, output="sos"), y)
    y += .18 * presence
    if key.startswith("h"):
        # Unlike the open cabin mic, the two remote stations use bandwidth-limited radio.
        high = {"zm_yunyang": 3750, "zf_xiaoni": 5600, "zm_yunjian": 4910}.get(style, 6600)
        y = signal.sosfilt(signal.butter(3, high, btype="lowpass", fs=rate, output="sos"), y)
        if style == "zm_yunjian":
            y = signal.resample(y, int(len(y)*1.043))
        if style != "zf_xiaobei":
            a = np.arange(len(y))/rate
            # Squelch fades quickly under consonants.
            y += np.random.default_rng(len(y)).normal(0,.0021,len(a)) * (np.exp(-a*41) + .032)
    if len(y) > span * rate:
        y = signal.resample(y, int(span * rate))
    y = .87 * np.tanh(y * (.175 / np.sqrt(np.mean(y*y))))
    y[:320] *= np.linspace(0, 1, 320)
    y[-520:] *= np.linspace(1, 0, 520)
    return y, speed


for key, info in bank.items():
    if args.only and key not in args.only:
        continue
    out, speed = render(*info)
    print(key, round(len(out) / rate, 2), round(speed, 2), info[1], flush=True)
    subprocess.run([args.ffmpeg, "-loglevel", "error", "-y", "-f", "f32le", "-ar",
                    str(rate), "-ac", "1", "-i", "pipe:0", "-codec:a", "libmp3lame",
                    "-b:a", "64k", "-map_metadata", "-1", str(dest / (key + ".mp3"))],
                   input=out.astype("<f4").tobytes(), check=True)

