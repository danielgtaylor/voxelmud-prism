"""Cache Prism's unnormalized FFT cell powers. Training only, never bundled."""

import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.fft import rfft

base = Path("build/v10")
cache = base / "cells"
cache.mkdir(exist_ok=True)


def transform(path):
    dst = cache / (path.stem + ".npy")
    if dst.exists():
        return
    y, rate = sf.read(path, dtype="float32")
    assert rate == 24000 and y.ndim == 1
    # At 24 kHz, match the duration of 2048 samples at 44.1 or 48 kHz.
    n = 1114 if sum(path.name.encode()) % 2 else 1024
    hz = rate / n
    w = np.blackman(n + 1)[:-1].astype("f") / n
    idx = np.arange(1, n // 2)
    cells = np.floor(
        64 * np.log(1 + (idx * hz - 30) / 360) / np.log(1 + 15970 / 360)
    ).astype(int)
    slices = np.searchsorted(cells, np.arange(57)) + 1
    frames = np.lib.stride_tricks.sliding_window_view(y, n)[::384]
    power = abs(rfft(frames * w)) ** 2
    power = np.add.reduceat(power, slices, axis=1)[:, :56]
    scale = np.quantile(power.sum(axis=1), 0.85)
    if scale > 1e-10 and len(power) > 60:
        np.save(dst, (power / scale).astype("f"))


# GuitarSet 1.1.0. The selected microphone performances cover six players.
for name in Path("scripts/instruments/guitarset.txt").read_text().splitlines():
    dst = base / "pool" / ("guitar_gs_" + name)
    if not dst.exists():
        subprocess.run(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-i",
                str(base / "guitar" / name),
                "-ac",
                "1",
                "-ar",
                "24000",
                str(dst),
            ],
            check=True,
        )

with ThreadPoolExecutor(4) as ex:
    list(ex.map(transform, sorted((base / "pool").glob("*.wav"))))
print(len(list(cache.glob("*.npy"))), "examples")
