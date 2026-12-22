"""Construct matched listening tests. Never read challenge/ during training."""

import csv
import io
import json
import zipfile
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt
from timbres import load, reserved

base = Path("build/v10")
folder = base / "challenge"
folder.mkdir(exist_ok=True)
rate = 48000
n = rate * 6
cases = []


def norm(x):
    assert np.isfinite(x).all() and x.std() > 1e-6
    return x / x.std()


def cut(x, count):
    x = np.tile(x, 1 + count // len(x)) if len(x) < count else x
    start = (len(x) - count) // 2
    return x[start : start + count]


def add(group, label, key, target, backing, lvl, **meta):
    # Give both listeners the same backing. Mix before normalization to
    # keep the two recordings identical outside the test part.
    a = norm(cut(target, n - rate))
    target = np.pad(a, (rate, 0)) * 10 ** (lvl / 20)
    backing = norm(backing)
    scale = 0.83 / max(np.max(np.abs(target + backing)), np.max(np.abs(backing)))
    x = np.stack([target, backing]) * scale
    x.astype("<f4").tofile(folder / f"{len(cases)}.f32")
    cases.append({"group": group, "part": label, "id": key, "gain": lvl, **meta})


def rhythm(i, with_bass=True):
    ref = np.fromfile(base / "held" / f"mix{i % 50}.f32", dtype="<f4").reshape(6, -1)
    return ref[1, :n] + (ref[2, :n] if with_bass else 0)


# Original electronic music buses are reserved exclusively for testing.
def read_mp3(source):
    x, r = sf.read(source, dtype="float32")
    if x.ndim == 2:
        x = x.mean(1)
    return load(source, rate) if r != rate else x


def synths():
    root = base / "electronic"
    for i, row in enumerate(csv.DictReader((root / "mix" / "metadata.csv").open())):
        buses = [
            read_mp3(root / "stems" / s / row["file_name"])
            for s in ["lead", "arp", "pads", "drums", "bass808", "fx"]
        ]
        target = sum(buses[:3])
        other = sum(buses[3:])
        # Loudest 5 s of synth per song, keeping the actual backing in sync.
        start = max(
            range(rate, len(target) - n, rate),
            key=lambda k: target[k : k + n - rate].std(),
        )
        add(
            "Electronic",
            "Synth",
            row["file_name"],
            target[start : start + n - rate],
            other[start - rate : start + n - rate],
            [-9, -6, -3, 0][i % 4],
        )
        for label, bus in zip(("Lead", "Arp", "Pads"), buses[:3], strict=True):
            # Use the same rhythm section with one synth bus at a time.
            k = max(
                range(rate, len(bus) - n, rate),
                key=lambda j: bus[j : j + n - rate].std(),
            )
            if bus[k : k + n - rate].std() > 1e-5:
                add(
                    label,
                    "Synth",
                    row["file_name"],
                    bus[k : k + n - rate],
                    other[k - rate : k + n - rate],
                    [-9, -6, -3, 0][i % 4],
                )
    root = base / "loops"
    for i, row in enumerate(json.loads((root / "manifest.json").read_text())):
        bass = row["role"] == "bass"
        add(
            "Loop " + row["role"],
            "Bass" if bass else "Synth",
            row["id"],
            load(root / row["filename"], rate),
            rhythm(i, not bass),
            [-9, -6, -3, 0][i % 4],
        )


def metal():
    with zipfile.ZipFile(base / "electric.zip") as z:
        paths = sorted(
            k
            for k in z.namelist()
            if k.startswith("P3_music/audio/micamp/") and k.endswith(".wav")
        )
        assert not any("P3_music" in x.name for x in (base / "cells").glob("*.npy"))
        guitars = [load(io.BytesIO(z.read(k)), rate) for k in paths]

    def riff(i):
        x = guitars[i % len(guitars)]
        start = (i * rate * 7) % (len(x) - n)
        x = norm(x[start : start + n])
        # Independent performance, drive and filter from the training data.
        y = np.clip(x * 1.6, -1, 1)
        return sosfilt(butter(2, [98, 5100], fs=rate, output="sos", btype="band"), y)

    for i in range(len(guitars)):
        add("Driven guitar", "Guitar", i, riff(i)[rate:], rhythm(i), -3)
    for i, r in enumerate(json.loads((base / "voice-test.json").read_text())):
        assert int(r["singer_id"]) in reserved
        x = load(base / "metal" / "audio" / r["file_name"], rate)
        add(
            r["name"],
            "Vocals",
            r["file_name"],
            x,
            norm(riff(i)) + norm(rhythm(i)),
            [-9, -6, -3, 0][i % 4],
            singer=int(r["singer_id"]),
        )


synths()
metal()
(folder / "cases.json").write_text(json.dumps(cases, indent=1))
print(len(cases), "trials")
