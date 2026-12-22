"""Fetch the rendered Nullsample buses for independent tests only."""

import csv
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

root = Path("build/v10/electronic")
root.mkdir(parents=True, exist_ok=True)
url = "https://huggingface.co/datasets/Maqsudjonpolatov/nullsample-multitrack/resolve/main/"


def fetch(path):
    dest = root / path
    dest.parent.mkdir(exist_ok=True, parents=True)
    if not dest.is_file():
        tmp = dest.with_suffix(".part")
        subprocess.run(
            [
                "curl",
                "-fsSL",
                "--retry",
                "3",
                "--max-time",
                "75",
                url + path,
                "-o",
                str(tmp),
            ],
            check=True,
        )
        tmp.replace(dest)
    return dest


with fetch("mix/metadata.csv").open() as f:
    rows = list(csv.reader(f))[1:]
    files = [row[0] for row in rows]
assert len(files) == 20 and all(Path(f).name == f and f.endswith(".mp3") for f in files)
buses = ["drums", "bass808", "lead", "arp", "pads", "fx"]
with ThreadPoolExecutor(4) as jobs:
    for i, _ in enumerate(
        jobs.map(fetch, [f"stems/{bus}/{file}" for file in files for bus in buses])
    ):
        if i % 12 == 0:
            print(i, flush=True)
