"""How do .milk files arrange inputs and motion? No preset code is run."""

import json
import re
import sys
from collections import Counter, defaultdict
from zipfile import ZipFile

audio = re.compile(r"\b(?:bass|treb|mid)(?:_att)?\b")
entries = re.compile(r"(?m)^[ \t]*(\w+)[ \t]*=[ \t]*\x60?([^\r\n]*)")
comment = re.compile(r"//[^\n]*|/\*.*?\*/", re.S)
tests = {
    "audio": audio,
    "envelope": re.compile(r"\b(?:bass|mid|treb)_att\b"),
    "threshold": re.compile(r"\b(?:above|below|equal|if)\s*\("),
    "random": re.compile(r"\brand\s*\("),
    "register": re.compile(r"\bq(?:[1-9]|[12]\d|3[012])\s*="),
    "transform": re.compile(r"\b(?:rot|zoom|dx|dy|cx|cy|warp|sx|sy)\s*="),
    "color": re.compile(r"\b(?:wave_[rgb]|[io]b_[rgb]|[rgb]2?)\s*="),
    "decay": re.compile(r"\bdecay\s*="),
}
motion = "--motion" in sys.argv[2:]
totals = defaultdict(Counter)
groups = Counter()
with ZipFile(sys.argv[1]) as z:
    for info in z.infolist():
        if not info.filename.lower().endswith(".milk"):
            continue
        group = info.filename.split("/")[1]
        body = z.read(info).decode("latin1").lower()
        data = dict(entries.findall(body))
        wave, shape = (
            [
                i
                for i in range(4)
                if data.get(f"{tag}code_{i}_enabled", "").strip() == "1"
            ]
            for tag in ("wave", "shape")
        )
        allowed = (
            "per_frame",
            "per_pixel",
            *(f"wave_{i}_" for i in wave),
            *(f"shape_{i}_" for i in shape),
        )
        code = comment.sub(
            "", "\n".join(v for k, v in data.items() if k.startswith(allowed))
        )
        flags = {k for k, rx in tests.items() if rx.search(code)}
        if wave:
            flags.add("waves")
        if shape:
            flags.add("shapes")
        if len(wave) + len(shape) > 1:
            flags.add("multi")
        if any(data.get(f"wavecode_{i}_bspectrum", "").strip() == "1" for i in wave):
            flags.add("spectrum")
        if any(data.get(f"wavecode_{i}_busedots", "").strip() == "1" for i in wave):
            flags.add("dots")
        if any(data.get(f"shapecode_{i}_textured", "").strip() == "1" for i in shape):
            flags.add("texture")
        if re.search(r"(?m)^\s*(warp|comp)_?\d+\s*=", body):
            flags.add("shader")
        for combo in (
            "audio threshold",
            "audio transform",
            "audio decay",
            "audio color",
            "audio threshold random",
            "audio envelope",
            "waves shapes",
            "waves shader",
        ):
            if set(combo.split()) <= flags:
                flags.add(combo)
        families = ["All", group]
        if motion:
            # This pass counts declared instances and sampled blur scales.
            # It does not infer visible objects or trace expression values.
            path = info.filename.partition("/")[2]
            families = ["All", path.rsplit("/", 1)[0]]
            if re.search(r"\btest\b", path, re.I):
                families.append("Test names")
            flags = set()
            copies = sum(
                int(float(data.get(f"shapecode_{i}_num_inst", "1"))) for i in shape
            )
            if copies >= 100:
                flags.add("100+ instances")
            if re.search(r"\binstance\b", code) and re.search(r"\b(?:sin|cos)\b", code):
                flags.add("instance and trigonometry")
            if tests["envelope"].search(code) and re.search(r"\b(?:bass|mid|treb)\b", code):
                flags.add("raw and attenuated")
            if "witchcraft" in path.lower():
                flags.add("witchcraft family")
            shader = comment.sub(
                "", "\n".join(v for k, v in data.items() if k.startswith(("warp_", "comp_")))
            )
            scales = set(re.findall(r"\bgetblur([1-3])\s*\(", shader))
            if len(scales) >= 2:
                flags.add("two or more blur scales")
        for name in families:
            groups[name] += 1
            totals[name].update(flags)
print(json.dumps({"files": groups, "features": totals}, indent=2, sort_keys=True))
