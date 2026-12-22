"""Inventory .milk files without executing or extracting any preset code.
Usage: python3 scripts/milk-scan.py path/to/pack.zip [other.milk ...]
"""

import collections
import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path


def analyze(data):
    text = data.decode("latin1")
    values = {}
    for row in text.splitlines():
        k, sep, v = row.partition("=")
        if sep:
            values[k.strip().lower()] = v.strip().lstrip("`").split("//")[0].strip()
    flags = set()

    def enabled(k):
        try:
            return float(values.get(k, 0)) > 0
        except ValueError:
            return False

    for k, v in values.items():
        if not v:
            continue
        if re.fullmatch(r"(warp|comp)_\d+", k):
            flags.add("shader")
        if re.fullmatch(r"per_frame_(init_)?\d+", k):
            flags.add("frame")
        if re.fullmatch(r"per_pixel_\d+", k):
            flags.add("mesh")
        m = re.fullmatch(r"(wave|shape)(?:code)?_(\d+)_(.*)", k)
        if m and enabled(m[1] + "code_" + m[2] + "_enabled"):
            flags.add("custom")
            if re.match(r"(init|per_frame|per_point)\d+", m[3]):
                flags.add("objectCode")
    if "shader" in flags:
        tier = "shaderPass"
    elif flags.intersection({"mesh", "objectCode"}):
        tier = "programmableGeometry"
    elif "frame" in flags:
        tier = "frameEquations"
    elif "custom" in flags:
        tier = "fixedCustom"
    else:
        tier = "baseSettingsOnly"
    return flags, tier


def read(path):
    if path.suffix.lower() == ".milk":
        if path.stat().st_size > 2**20:
            raise ValueError("Large file")
        yield path.read_bytes()
        return
    with zipfile.ZipFile(path) as z:
        total = 0
        for item in z.infolist():
            if not item.filename.lower().endswith(".milk"):
                continue
            total += item.file_size
            if item.file_size > 2**20 or total > 512 * 2**20:
                raise ValueError("Pack scan limit")
            yield z.read(item)


def profile(path):
    all_files = collections.Counter()
    unique = collections.Counter()
    seen = set()
    for data in read(path):
        flags, tier = analyze(data)
        sha = hashlib.sha256(data).digest()
        for counter in [all_files] if sha in seen else [all_files, unique]:
            counter["files"] += 1
            counter.update(flags)
            counter[tier] += 1
        seen.add(sha)
    return {"raw": all_files, "distinct": unique}


if __name__ == "__main__":
    print(json.dumps({p.stem: profile(p) for p in map(Path, sys.argv[1:])}, indent=2))
