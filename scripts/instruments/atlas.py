"""Prepare a small licensed training pool. Run from the project root."""

import concurrent.futures
import json
import random
import subprocess
from pathlib import Path

base = Path("build/v10")
url = "https://huggingface.co/datasets/kvnloo/sound-atlas-stems/resolve/main/"


def fetch(name, path):
    if not path.exists():
        subprocess.run(
            [
                "curl",
                "-fsSL",
                "--max-time",
                "55",
                "--retry",
                "2",
                url + name,
                "-o",
                str(path) + ".part",
            ],
            check=True,
        )
        Path(str(path) + ".part").replace(path)


fetch("stems.json", base / "stems.json")
fetch("CREDITS.md", base / "credits.md")
songs = json.loads((base / "stems.json").read_text())["tracks"]
pool = base / "pool"
pool.mkdir(parents=True, exist_ok=True)
guitars = [
    "Groundwork",
    "Slow Ska Game Loop",
    "Comin Round the Mountain",
    "Motivator",
    "Cold Sober",
    "Guts and Bourbon",
    "Organic Grunge",
    "Fireflies and Stardust",
    "Hillbilly Swing",
    "Move Forward",
    "Del Rio Bravo",
    "The Whip (Extended Version)",
    "Wet Riffs",
    "Daily Beetle",
    "Life of Riley",
    "Bet You Can",
    "Hustle",
    "Sunday Dub",
    "Blue Ska",
    "Ready Aim Fire",
    "Summon the Rawk",
    "Upbeat Forever",
    "Metalmania",
    "Pale Rider",
    "River Valley Breakdown",
    "Easy Lemon",
    "I Feel You",
    "Bicycle",
    "Summer Day",
    "Iron Bacon",
    "B-Roll",
    "Montauk Point",
    "Medusa",
    "Motherlode",
    "Autumn Day",
    "Happy Bee - Surf",
    "Drankin Song",
    "Jellyfish in Space",
    "There It Is",
    "Funin and Sunin",
    "Surf Shimmy",
    "Wah Game Loop",
    "Raw",
    "BossaBossa",
    "Bossa Antigua",
    "Jazz Brunch",
    "Montego",
    "Over Under",
    "Mandeville",
    "Old Road",
    "OctoBlues",
    "Casa Bossa Nova",
    "Wretched Destroyer",
    "Grim Idol",
    "Gypsy Shoegazer",
    "Funky Chunk",
    "Southern Gothic",
    "Gonna Start",
    "On My Way",
    "The Complex",
    "Wagon Wheel",
    "Aggressor",
    "Lagoa v2",
    "Bummin on Tremelo",
]
credits = {
    line.split("`")[1]: line
    for line in (base / "credits.md").read_text().splitlines()
    if line.startswith("- `inc-")
}
chosen = []
random.seed(81)
for inst, count in [
    ("drums", 80),
    ("bass", 80),
    ("other", 65),
    ("piano", 25),
    ("guitar", 80),
]:
    rows = [
        (id, s)
        for id in sorted(credits)
        if id in songs and songs[id]["dur"] > 24
        for s in songs[id]["stems"]
        if s["k"] == inst
        and s["on"] > 0.54
        and (inst != "guitar" or credits[id].split('"')[1] in guitars)
    ]
    chosen += random.sample(rows, min(count, len(rows)))
print(len(chosen), flush=True)


def download(row):
    id, s = row
    f = base / s["f"]
    assert f.parent == base / "stems" / id and f.name == s["k"] + ".webm"
    f.parent.mkdir(exist_ok=True, parents=True)
    dst = pool / (s["k"] + "_" + id + ".wav")
    if not dst.exists():
        fetch(s["f"], f)
        subprocess.run(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-y",
                "-ss",
                str(min(42, songs[id]["dur"] * 0.21)),
                "-i",
                str(f),
                "-t",
                "43",
                "-ac",
                "1",
                "-ar",
                "24000",
                str(dst),
            ],
            check=True,
        )


with concurrent.futures.ThreadPoolExecutor(5) as ex:
    for i, _ in enumerate(ex.map(download, chosen)):
        if i % 50 == 0:
            print(i, flush=True)
(base / "sources.txt").write_text(
    "\n".join(credits[id] for id in sorted({x[0] for x in chosen}))
)
