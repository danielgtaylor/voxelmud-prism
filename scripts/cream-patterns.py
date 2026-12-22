"""Static inventory of shader techniques, by files and distinct shader bodies.

python3 scripts/cream-patterns.py build/v10/cream.zip > docs/cream-patterns.json
No preset, expression, texture or shader is loaded into a graphics runtime.
"""

import json
import re
import sys
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

REVISION = "0180df21f5e0bd39b9060cc5de420ed2f1f9e509"
ARCHIVE = f"https://codeload.github.com/projectM-visualizer/presets-cream-of-the-crop/zip/{REVISION}"
ROW = re.compile(
    r"^[ \t]*(warp|comp)_?\d+[ \t]*=[ \t]*`?(.*)$", re.MULTILINE | re.IGNORECASE
)
COMMENT = re.compile(r"//[^\n]*|/\*.*?\*/", re.DOTALL)
SAMPLE = re.compile(r"\b(?:getpixel|getblur[123]|tex[23]d(?:bias|lod|grad|proj)?)\s*\(")
INLINE_IMAGE = re.compile(
    r"\b(?:getpixel|getblur[123]|tex2d(?:bias|lod|proj|grad)?\s*\(\s*sampler_(?:[fpcw]{2}_)?(?:main|blur[123]))\b"
)
NEGATIVE_BLUR = re.compile(
    r"(?:-=|-)\s*(?:\(?\s*(?:(?:\d*\.)?\d+\s*\*\s*)?)getblur[123]\s*\("
)
SURFACE = re.compile(r"\bsampler_(?:[fpcw]{2}_)?(main|blur[123]|noise\w*)\b")
ASSIGN = re.compile(r"\b([a-z_]\w*)\s*(\.\w+)?\s*([+*/-]?)=(?!=)")
NAME = re.compile(r"(?<![\w.])[a-z_]\w*")
ALIAS = re.compile(r"^\s*#define\s+(\w+)\s+(getpixel|getblur[123])\b", re.MULTILINE)
SPACE = re.compile(r"\s+")
NUMERIC = re.compile(r"(?<![\w.])(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?f?(?!\w)")
MARKERS = {
    "echo_label": r"\buv_echo\b",
    "audio_in_shader": r"\b(?:bass|mid|treb)(?:_att)?\b",
    "passed_register": r"\bq(?:[1-9]|[12]\d|3[012])\b",
    "palette": r"\bhue_shader\b",
    "normalization": r"\bnormalize\s*\(",
    "channel_permutation": r"\.(?:yzx|zxy|zyx|gbr|brg|bgr)\b",
    "continuous_time": r"\btime\b",
    "per_frame_random": r"\brand_frame\b",
    "power_curve": r"\bpow\s*\(",
    "arctangent": r"\batan2\s*\(",
    "fraction": r"\bfrac\s*\(",
    "original_coords": r"\buv_orig\b",
    "coordinate_scale": r"\btexsize\b",
    "channel_vector": r"\bblurry_color\s*\.xy\b",
}
MARKERS = {name: re.compile(pattern) for name, pattern in MARKERS.items()}


def sample_calls(expr):
    """Read balanced arguments without evaluating them."""
    for match in SAMPLE.finditer(expr):
        start = match.end()
        depth = 1
        for i in range(start, len(expr)):
            if expr[i] == "(":
                depth += 1
            elif expr[i] == ")":
                depth -= 1
                if not depth:
                    break
        else:
            continue
        args = expr[start:i]
        if match[0].startswith("get"):
            yield match[0][3:].strip(" ("), args
        else:
            sampler, comma, args = args.partition(",")
            if not comma:
                continue
            key = SURFACE.search(sampler)
            yield key[1] if key else "external", args


def classify(code):
    markers = {key for key, regex in MARKERS.items() if regex.search(code)}
    for var, alias in ALIAS.findall(code):
        code = re.sub(r"\b" + re.escape(var) + r"(?=\s*\()", alias, code)
    # Conservative single-pass approximation. Propagate image-derived values through
    # simple assignments. Treat components of the same vector as one variable.
    derived = set()
    blur = set()
    picture = 0
    for raw in code.split(";"):
        stmt = ASSIGN.search(raw)
        expr = raw[stmt.end() :] if stmt else raw
        sampled = False
        for kind, coords in sample_calls(expr):
            if kind.startswith("noise"):
                markers.add("noise")
                if kind.startswith("noisevol"):
                    markers.add("volume_noise")
            elif kind == "external":
                markers.add("other_sampler")
            else:
                sampled = True
                if kind.startswith("blur"):
                    blur.add(kind)
                else:
                    picture += 1
                if derived.intersection(NAME.findall(coords)) or INLINE_IMAGE.search(
                    coords
                ):
                    markers.add("image_guided_read")
                if re.search(r"\buv_echo\b", coords):
                    markers.add("echo_read")
        if stmt:
            var, swizzle, op = stmt.groups()
            if sampled or derived.intersection(NAME.findall(expr)):
                derived.add(var)
            elif not op and not swizzle:
                derived.discard(var)
    if NEGATIVE_BLUR.search(code):
        markers.add("subtract_blur")
    if picture >= 2:
        markers.add("multiple_main_reads")
    if blur:
        markers.add("blur")
    if len(blur) >= 2:
        markers.add("multiple_blur_scales")
    if len(blur) >= 3:
        markers.add("three_blur_scales")
    if re.search(r"\b(?:dx|gx1)\s*=", code) and re.search(r"\b(?:dy|gy1)\s*=", code):
        markers.add("xy_pair")
    for first, second, label in [
        ("xy_pair", "image_guided_read", "xy_resample"),
        ("multiple_blur_scales", "subtract_blur", "multiscale_minus"),
        ("per_frame_random", "noise", "dither_clue"),
        ("xy_pair", "normalization", "xy_normal"),
        ("multiple_blur_scales", "xy_pair", "multiscale_xy"),
        ("volume_noise", "continuous_time", "time_and_volume_noise"),
        ("arctangent", "fraction", "polar_repeat_clue"),
        ("blur", "power_curve", "blur_and_power"),
        ("echo_read", "multiple_main_reads", "echo_and_main_pair"),
        ("other_sampler", "image_guided_read", "external_and_resample"),
    ]:
        if {first, second} <= markers:
            markers.add(label)
    return markers


def analyze(path):
    patterns = defaultdict(Counter)
    unique = defaultdict(dict)
    families = defaultdict(set)
    columns = Counter()
    catalog = defaultdict(Counter)
    pairs = set()
    total = 0
    with ZipFile(path) as pack:
        for entry in pack.infolist():
            if not entry.filename.lower().endswith(".milk"):
                continue
            total += entry.file_size
            if total > 512 * 2**20 or entry.file_size > 2**20:
                raise ValueError("Unexpected pack size")
            folder = entry.filename.split("/")[1]
            code = defaultdict(list)
            for key, value in ROW.findall(pack.read(entry).decode("latin1").lower()):
                code[key].append(value)
            flags = {}
            pair = []
            for stage in ("warp", "comp"):
                src = COMMENT.sub("", "\n".join(code[stage])).strip()
                canonical = SPACE.sub("", src)
                pair.append(sha256(canonical.encode()).hexdigest())
                if not canonical:
                    continue
                if canonical not in unique[stage]:
                    markers = classify(src)
                    unique[stage][canonical] = markers
                    patterns[f"{stage}_distinct"].update(markers)
                    families[stage].add(SPACE.sub("", NUMERIC.sub("#", src)))
                flags[stage] = unique[stage][canonical]
                patterns[stage].update(flags[stage])
                columns[stage] += 1
            columns["presets"] += 1
            catalog[folder]["files"] += 1
            if not flags:
                continue
            columns["shaders"] += 1
            new_pair = tuple(pair) not in pairs
            pairs.add(tuple(pair))
            catalog[folder]["shaders"] += 1
            markers = set.union(*flags.values())
            if new_pair:
                patterns["either_distinct_pairs"].update(markers)
            patterns["either"].update(markers)
            catalog[folder].update(markers)
            if len(flags) == 2:
                columns["both"] += 1
                for first in ("image_guided_read", "blur", "noise", "xy_resample"):
                    if first in flags["warp"]:
                        for other in (
                            "xy_normal",
                            "multiple_blur_scales",
                            "echo_read",
                            "blur_and_power",
                            "multiscale_minus",
                            "image_guided_read",
                        ):
                            if other in flags["comp"]:
                                patterns["warp_then_comp"][first + " + " + other] += 1
                                if new_pair:
                                    patterns["warp_then_comp_distinct_pairs"][
                                        first + " + " + other
                                    ] += 1
    for stage in ("warp", "comp"):
        columns[stage + "_distinct"] = len(unique[stage])
        columns[stage + "_number_agnostic"] = len(families[stage])
    columns["distinct_pairs"] = len(pairs)
    return {
        "archive": ARCHIVE,
        "zip_sha256": sha256(path.read_bytes()).hexdigest(),
        "counts": columns,
        "markers": patterns,
        "by_folder": catalog,
    }


if __name__ == "__main__":
    print(json.dumps(analyze(Path(sys.argv[1])), sort_keys=True, indent=2))
