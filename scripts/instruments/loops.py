"""CC0 single-role synth loops from FSLD 1.0. Held out from training."""

import io
import json
import struct
import subprocess
import zipfile
import zlib
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

root = Path("build/v10/loops")
url = "https://zenodo.org/records/3967852/files/"
cc0 = "http://creativecommons.org/publicdomain/zero/1.0/"
size = 8_841_802_341
# The ZIP64 directory and metadata.json both fit in the final 5 MB.
offset = size - 5_000_000


def fetch(name, count, start=None):
    args = [
        "curl",
        "-fsSL",
        "--retry",
        "3",
        "--max-time",
        "60",
        "--max-filesize",
        str(count),
    ]
    if start is not None:
        args.extend(["--range", f"{start}-{start + count - 1}"])
    data = subprocess.check_output(args + [url + name])
    if len(data) != count:
        raise ValueError(f"Unexpected length for {name} at {start}")
    return data


class Directory(io.BytesIO):
    """Keep ZIP64 positions absolute while buffering only the tail."""

    def seek(self, pos, whence=io.SEEK_SET):
        if whence == io.SEEK_SET:
            pos -= offset
        return super().seek(pos, whence) + offset

    def tell(self):
        return super().tell() + offset


def candidates(records):
    votes = defaultdict(set)
    with zipfile.ZipFile(io.BytesIO(fetch("annotations.zip", 1_564_890))) as labels:
        for path in labels.namelist():
            if not path.endswith(".json"):
                continue
            d = json.loads(labels.read(path))
            roles = [k for k, enabled in d["instrumentation"].items() if enabled]
            keep = (
                not d.get("discard") and not d.get("save_for_later") and len(roles) == 1
            )
            votes[Path(path).stem.removeprefix("sound-")].add(
                roles[0] if keep else None
            )
    for sid, roles in votes.items():
        if len(roles) != 1 or sid not in records:
            continue
        role = next(iter(roles))
        m = records[sid]
        if role not in ("bass", "melody", "chords") or m["license"] != cc0:
            continue
        if "synth" not in " ".join([m["name"], *m["tags"]]).lower():
            continue
        yield {
            "id": int(sid),
            "role": role,
            "filename": f"{role}/{int(sid)}.wav",
            "title": m["name"],
            "author": m["username"],
            "license": cc0,
        }


def retrieve(row):
    dest = root / row["filename"]
    item = files[row["id"]]
    if dest.exists() and zlib.crc32(dest.read_bytes()) == item.CRC:
        return
    # Allow space for the variable-length local header before the data.
    raw = fetch("FSL10K.zip", item.compress_size + 512, item.header_offset)
    start = 30 + sum(struct.unpack_from("<HH", raw, 26))
    if raw[:4] != b"PK\x03\x04" or start > 512:
        raise ValueError(item.filename)
    data = raw[start : start + item.compress_size]
    if item.compress_type == zipfile.ZIP_DEFLATED:
        data = zlib.decompress(data, -15)
    if len(data) != item.file_size or zlib.crc32(data) != item.CRC:
        raise ValueError(f"Corrupt member {item.filename}")
    dest.write_bytes(data)


with zipfile.ZipFile(Directory(fetch("FSL10K.zip", size - offset, offset))) as index:
    files = {
        int(Path(i.filename).name.split("_")[0]): i
        for i in index.infolist()
        if i.filename.startswith("audio/wav/") and i.filename.endswith(".wav")
    }
    rows = sorted(
        candidates(json.loads(index.read("metadata.json"))),
        key=lambda r: (r["role"], r["id"]),
    )
assert Counter(r["role"] for r in rows) == {"melody": 30, "bass": 9, "chords": 6}
print(
    len(rows),
    "loops,",
    sum(files[r["id"]].compress_size for r in rows),
    "compressed bytes",
    flush=True,
)
for role in ("melody", "bass", "chords"):
    (root / role).mkdir(parents=True, exist_ok=True)
with ThreadPoolExecutor(3) as jobs:
    for n, _ in enumerate(jobs.map(retrieve, rows), 1):
        if n % 10 == 0:
            print(n, flush=True)
(root / "manifest.json").write_text(json.dumps(rows, indent=2) + "\n")
print(len({r["author"] for r in rows}), "creators")
