"""Additional training timbres. No test singers or test synth engines."""

import csv
import io
import json
import math
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

root = Path("build/v10")
pool = root / "pool"
reserved = {3, 8, 12, 17, 22}


def load(source, rate=24000):
    x, r = sf.read(source, dtype="float32")
    if x.ndim == 2:
        x = x.mean(1)
    d = math.gcd(rate, r)
    return resample_poly(x, rate // d, r // d)


def save(name, x):
    if len(x) > 24000 and np.max(np.abs(x)) > 0.0002:
        sf.write(pool / name, x * 0.84 / np.max(np.abs(x)), 24000)


def voices():
    metal = root / "metal"
    chosen = {
        r["file_name"]
        for r in csv.DictReader((metal / "folds.csv").open())
        if r["split0"] != "-"
    }
    rows = [
        r
        for r in csv.DictReader((metal / "files.csv").open())
        if r["file_name"] in chosen
    ]
    assert len(rows) == 760
    training = [r for r in rows if int(r["singer_id"]) not in reserved]
    held = [
        r for r in rows if int(r["singer_id"]) in reserved and r["vowel"] == "lyrics"
    ]
    (root / "voice-test.json").write_text(json.dumps(held, indent=1))

    def add(row):
        prefix = "clean" if row["name"] == "ClearVoice" else "rough"
        path = metal / "audio" / row["file_name"]
        assert path.parent == metal / "audio"
        save(prefix + "_" + path.name, load(path))

    with ThreadPoolExecutor(3) as ex:
        list(ex.map(add, training))
    print("EMVD training", len(training), "held lyrics", len(held))


def patches():
    # Transpose each single-key patch to several registers. Vary duration
    # so that the classifier cannot key on a single pitch or release time.
    rng = np.random.default_rng(2910)
    with zipfile.ZipFile(root / "fm.zip") as z:
        names = sorted(
            n
            for n in z.namelist()
            if n.startswith("audio_long/") and n.endswith(".wav")
        )
        assert len(names) == 373
        for i, n in enumerate(names):
            data = z.read(n)
            pieces = [
                load(io.BytesIO(data), int(24000 * 2 ** (semi / 12)))[
                    : int(rng.integers(18000, 81000))
                ]
                for semi in rng.choice(np.arange(-12, 12), size=3, replace=False)
            ]
            save(f"keys_fm{i}.wav", np.concatenate(pieces))


def guitars():
    # Competing distorted guitars are hard negatives for harsh vocals.
    for i, name in enumerate(
        Path("scripts/instruments/guitarset.txt").read_text().splitlines()
    ):
        x = load(root / "guitar" / name)
        drive = 10 ** ((i % 5 + 1) / 4)
        y = np.tanh(drive * x / (x.std() * 3 + 1e-6))
        filt = butter(
            3, [75, 3200 + 500 * (i % 7)], btype="band", fs=24000, output="sos"
        )
        save(f"guitar_drive{i}.wav", sosfilt(filt, y))


if __name__ == "__main__":
    import sys

    for fn in [patches, guitars, voices]:
        if len(sys.argv) == 1 or fn.__name__ in sys.argv:
            fn()
