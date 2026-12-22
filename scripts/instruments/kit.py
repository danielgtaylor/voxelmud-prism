"""Prepare independent, synchronized reference stems for local tests only."""

import io
import zipfile
from pathlib import Path

import numpy as np
import soundfile as sf

base = Path("build/v10")
with zipfile.ZipFile(base / "kit.zip") as z:
    for i in range(6):
        tracks = np.zeros((6, 720000), dtype="<f4")
        for name in z.namelist():
            if name.startswith("Demo" + str(i + 1) + "/") and name.endswith(".wav"):
                f = name.split("/")[1]
                part = next(
                    (
                        index
                        for index, keywords in enumerate(
                            [
                                ["Vocal", "Harmony"],
                                ["Drums"],
                                ["Bass"],
                                ["Guitar", "AG Guitar"],
                                ["Mix"],
                            ]
                        )
                        if any(k in f for k in keywords)
                    ),
                    5,
                )
                x, rate = sf.read(io.BytesIO(z.read(name)), dtype="float32")
                assert rate == 48000 and len(x) == 720000
                tracks[part] += x.mean(axis=1)
        summed = tracks[:4].sum(axis=0) + tracks[5]
        print(
            i + 1,
            "RMS dB",
            (10 * np.log10((tracks**2).mean(axis=1))).round(1),
            "mix vs sum",
            round(np.corrcoef(tracks[4], summed)[0, 1], 3),
        )
        tracks.tofile(base / f"demo{i + 1}.f32")
