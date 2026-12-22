"""Research-only SiSEC18 test excerpts. These and the 12 additional
GuitarSet files never enter pool/ or cells/. Do not package any audio."""

import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

base = Path("build/v10")
fresh = "--fresh" in sys.argv
root = base / ("fresh" if fresh else "held")
test = sorted((root / ("train" if fresh else "test")).glob("*.stem.mp4"))
guitar = Path("scripts/instruments/guitar-test.txt").read_text().splitlines()
assert len(test) == (94 if fresh else 50) and set(guitar).isdisjoint(
    Path("scripts/instruments/guitarset.txt").read_text().splitlines()
)


def decode(path, channel=0):
    raw = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(path),
            "-map",
            f"0:a:{channel}",
            "-f",
            "f32le",
            "-ar",
            "48000",
            "-ac",
            "1",
            "-",
        ]
    )
    return np.frombuffer(raw, dtype="<f4")


def extract(pair):
    i, path = pair
    # Original MUSDB ordering is mix, drums, bass, other, vocals.
    parts = [decode(path, k) for k in (4, 1, 2, 0, 3)]
    length = min(map(len, parts))
    assert length > 48000 * 6
    out = np.zeros((6, length), dtype="<f4")
    out[[0, 1, 2, 4, 5]] = [x[:length] for x in parts]
    corr = float(np.corrcoef(out[4], out[:3].sum(0) + out[5])[0, 1])
    assert corr > 0.94, (i, corr)
    out.tofile(root / f"mix{i}.f32")
    if not fresh and i < len(guitar):
        x = decode(base / "guitar" / guitar[i])
        # Extra stress test on unplayed guitar performances with competing
        # singing, bass and drums. No labelling of the original 'other' stem.
        x = x[(len(x) - length) // 2 :][:length]
        out[3] = x * (0.45 * out[4].std() / max(x.std(), 1e-5))
        out[5].fill(0)
        out[4] = out[:4].sum(0)
        out.tofile(root / f"guitar{i}.f32")
    return {
        "song": path.stem.removesuffix(".stem"),
        "index": i,
        "seconds": round(length / 48000, 3),
        "corr": round(corr, 4),
    }


with ThreadPoolExecutor(3) as executor:
    files = list(executor.map(extract, enumerate(test)))
(root / "songs.json").write_text(json.dumps(files, indent=2))
print(len(files), "mixes", sum(d["seconds"] for d in files), "seconds")
