"""Assemble original recorded sections and export timed captions for the film.
Input audio files are local stereo or mono 48 kHz signed 16 bit PCM WAVs.
Use your own recorded speech and adapt the edit points in timeline.json.
"""

import wave, json, sys
import numpy as np
from pathlib import Path

root = Path(__file__).resolve().parents[2]
scratch = Path(sys.argv[1])
out = root / "learning"
out.mkdir(exist_ok=True)
timeline = json.loads(Path(__file__).with_name("timeline.json").read_text())
sr = 48000


def stamp(t):
    h, r = divmod(round(t * 1000), 3600000)
    m, r = divmod(r, 60000)
    s, ms = divmod(r, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def fade(data, n):
    data[:n] *= np.linspace(0, 1, n) ** 2
    data[-n:] *= np.linspace(1, 0, n) ** 2


def wav(path, data):
    with wave.open(str(path), "wb") as w:
        w.setparams((1, 2, sr, 0, "NONE", "not compressed"))
        w.writeframes((np.clip(data, -0.994, 0.994) * 32767).astype("<i2").tobytes())


cues = [[], []]
offset = 0
segments = []
for j, (duration, cuts, captions) in enumerate(timeline):
    mix = np.zeros(round(duration * sr))
    with wave.open(str(scratch / "narration" / f"step{j}.wav")) as w:
        assert w.getframerate() == sr and w.getsampwidth() == 2
        a = (
            np.frombuffer(w.readframes(w.getnframes()), "<i2")
            .reshape(-1, w.getnchannels())
            .mean(axis=-1)
            / 32768
        )
    for cut in cuts:
        begin, end, to = cut[:3]
        take = a[round(begin * sr) : round(end * sr)].copy()
        fade(take, min(len(take) // 8, round(sr * (cut[3] if len(cut) > 3 else 0.025))))
        idx = round(to * sr)
        assert idx + len(take) <= len(mix), (j, idx + len(take), len(mix))
        mix[idx : idx + len(take)] += take
    # Match speech level rather than matching the pauses.
    chunks = mix.reshape(-1, sr // 10)
    rms = np.sqrt((chunks**2).mean(axis=1))
    loud = np.sqrt((rms[rms > 0.07 * rms.max()] ** 2).mean())
    mix *= 0.1 / loud
    mix = 0.94 * np.tanh(mix / 0.94)
    print(j, offset, duration, "peak", round(abs(mix).max(), 2))
    wav(scratch / f"listen{j}.wav", mix)
    segments.append(mix)
    prev = 0
    for start, end, en, zh in captions:
        assert prev <= start < end <= duration
        prev = end
        for language, caption in enumerate([en, zh]):
            line = f"{len(cues[language]) + 1}\n{stamp(offset + start)} --> {stamp(offset + end)}\n{caption}\n"
            cues[language].append(line)
    offset += duration
for language, txt in zip(["en", "zh-Hant"], cues):
    (out / f"BayLab-walkthrough.{language}.srt").write_text(
        "\n".join(txt), encoding="utf-8"
    )
wav(scratch / "voice.wav", np.concatenate(segments))
