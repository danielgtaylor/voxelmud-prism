"""Static markers in public MilkDrop collections. Read ZIP members as data only.

python3 scripts/milkdrop-census.py DIRECTORY > docs/milkdrop-counts.json
Use ARCHIVES below to obtain a ZIP per pack. No shader execution or extraction.
"""
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path
import json
import re
import sys
from zipfile import ZipFile


ARCHIVES = {
    "milkdrop-original": "e03b83e3338d8f1ed6cbcf908c719f249ef24288",
    "projectm-classic": "14a6244a7d32eb7e114e1a92d1cb93358cdcc54a",
    "cream-of-the-crop": "0180df21f5e0bd39b9060cc5de420ed2f1f9e509",
    "en-d": "fff71ea81223109f3558351667eef851f2781c96",
    "butterchurn": "c10e2616762f262de898e5d4c1f162a3e01340c1",
}
COMMENT = re.compile(r"//[^\n]*|/\*.*?\*/", re.S)
KEY = re.compile(r"(per_frame(?:_init)?|per_pixel|warp|comp|(?:wave|shape)_\d+_(?:init|per_frame|per_point))_?\d+$")
BLUR = re.compile(r"\b(?:getblur[123]\s*\(|sampler_(?:[fc][wc]_)?blur[123]\b)")
NOISE = re.compile(r"\bsampler_(?:[fc][wc]_)?noise(?:vol)?[a-z_0-9]*\b")
BANDS = re.compile(r"\b(bass|mid|treb)(_att)?\b")
Q = re.compile(r"\bq([1-9]|[12]\d|3[012])\b")
SAMPLES = re.compile(r"\bvalue[12]\b")
PATH = re.compile(r"\bsample\b")
X = re.compile(r"\bx\s*=(?!=)")
Y = re.compile(r"\by\s*=(?!=)")
SELF_ADD = re.compile(r"\b([a-z_]\w*)\s*=\s*\1\s*[+-]([^;\n]+)")
SPACE = re.compile(r"\s+")
SLOT = re.compile(r"(wave|shape)code_(\d+)_enabled$")
SKIP_FINISH = re.compile(rb"^\s*(?:comp_?\d+|frating)\s*=", re.I)


def scalar(d, key):
    try:
        return float(d.get(key, "0"))
    except ValueError:
        return 0


def parse(body):
    values = {}
    chunks = defaultdict(list)
    # The labels, functions and audio variables we test for are ASCII.
    for line in body.decode("latin1").lower().split("\n"):
        k, eq, value = line.partition("=")
        if not eq:
            continue
        k = k.strip()
        value = value.strip().lstrip(chr(96))
        code = KEY.fullmatch(k)
        if code:
            chunks[code[1]].append(value)
        else:
            values[k] = value
    parts = defaultdict(str, {
        k: COMMENT.sub("", "\n".join(v)).strip() for k, v in chunks.items()
    })
    waves, shapes = [], []
    for k in values:
        m = SLOT.fullmatch(k)
        if m and scalar(values, k) != 0:
            (waves if m[1] == "wave" else shapes).append(m[2])
    points = [parts[f"wave_{i}_per_point"] for i in waves]
    point = "\n".join(points)
    frame = parts["per_frame"]
    warp, comp = parts["warp"], parts["comp"]
    shaders = warp + "\n" + comp
    mesh = parts["per_pixel"]
    objects = "\n".join(parts[f"{t}_{i}_per_frame"]
                        for t, ids in [("wave", waves), ("shape", shapes)] for i in ids)
    active = "\n".join([frame, mesh, point, objects, shaders])
    bands = set(BANDS.findall(active))
    raw = {name for name, suffix in bands if not suffix}
    att = {name for name, suffix in bands if suffix}
    carried = set(Q.findall(frame))
    shader_q = set(Q.findall(shaders))
    flags = {
        "wave": bool(waves),
        "two_waves": len(waves) >= 2,
        "wave_point": bool(point.strip()),
        "wave_reads_samples": bool(SAMPLES.search(point)),
        "wave_path_no_values": not SAMPLES.search(point) and any(
            PATH.search(p) and X.search(p) and Y.search(p) for p in points
        ),
        "wave_spectrum": any(scalar(values, f"wavecode_{i}_bspectrum") for i in waves),
        "wave_dots": any(scalar(values, f"wavecode_{i}_busedots") for i in waves),
        "shape": bool(shapes),
        "two_shapes": len(shapes) >= 2,
        "shape_instances": any(scalar(values, f"shapecode_{i}_num_inst") > 1 for i in shapes),
        "shape_textured": any(scalar(values, f"shapecode_{i}_textured") for i in shapes),
        "shape_and_wave": bool(shapes and waves),
        "neither_custom": not shapes and not waves,
        "mesh_code": bool(mesh),
        "warp_code": bool(warp),
        "comp_code": bool(comp),
        "both_shader_stages": bool(warp and comp),
        "warp_blur": bool(BLUR.search(warp)),
        "comp_blur": bool(BLUR.search(comp)),
        "any_blur": bool(BLUR.search(shaders)),
        "noise_sampler": bool(NOISE.search(shaders)),
        "named_audio": bool(bands),
        "all_three_raw": len(raw) == 3,
        "raw_and_att_same_band": bool(raw & att),
        "frame_audio_self_add": any(BANDS.search(expr) for _, expr in SELF_ADD.findall(frame)),
        "raw_and_att_in_frame": any((b, "") in BANDS.findall(frame)
                                    and (b, "_att") in BANDS.findall(frame) for b in raw & att),
        "frame_and_shader_share_q": bool(carried & shader_q),
        "frame_and_mesh_share_q": bool(carried & set(Q.findall(mesh))),
        "warp_multi_read": len(re.findall(r"\b(?:getpixel\s*\(|tex2d\s*\(\s*sampler_(?:[fc][wc]_)?main\b)", warp)) >= 2,
        "explicit_beat_name": bool(re.search(r"\b[a-z0-9_]*beat[a-z0-9_]*\b", active)),
    }
    path = None
    if flags["wave_path_no_values"]:
        path = tuple(SPACE.sub("", p) for p in points)
    return {k for k, v in flags.items() if v}, SPACE.sub("", warp), SPACE.sub("", comp), path


def summary(rows):
    counts = Counter()
    for row in rows:
        counts.update(row)
    return {"files": len(rows), **dict(sorted(counts.items()))}


def reuse(pairs):
    # Exclude short boilerplate. Long common templates can still survive.
    variants = defaultdict(set)
    for a, b in pairs:
        if min(len(a), len(b)) >= 256:
            variants[a].add(b)
    return {
        "eligible_bodies": len(variants),
        "at_least_3_partners": sum(len(v) >= 3 for v in variants.values()),
        "most_partners": max((len(v) for v in variants.values()), default=0),
    }


def strict_match(body):
    # Even a whitespace, parameter or comment change outside the
    # composite and rating lines splits two files into different groups.
    return sha256(b"\n".join(line for line in body.splitlines()
                             if not SKIP_FINISH.match(line))).digest()


def survey(folder):
    unique = {}
    results = {}
    for pack, rev in ARCHIVES.items():
        repo = "jberg/butterchurn-presets" if pack == "butterchurn" else f"projectM-visualizer/presets-{pack}"
        with ZipFile(folder / (pack + ".zip")) as z:
            if z.comment.decode() != rev:
                raise ValueError(f"Expected {pack} at {rev}")
            rows, pairs, seen = [], [], set()
            category = defaultdict(list)
            subfolders = Counter()
            path_groups = defaultdict(Counter)
            finishes = defaultdict(set)
            with_base = []
            if pack == "butterchurn":
                base = next(p for p in z.namelist() if p.count("/") == 1 and p.endswith("/base.js"))
                with_base = re.findall(r'/converted/([^"]+)\.json', z.read(base).decode())
            for f in z.infolist():
                if not f.filename.lower().endswith(".milk"):
                    continue
                if f.file_size > 2_000_000:
                    raise ValueError("Unexpected preset size")
                body = z.read(f)
                key = sha256(body).digest()
                if key not in unique:
                    unique[key] = parse(body)
                flags, warp, comp, path = unique[key]
                if path:
                    path_groups["all"][path] += 1
                if min(len(warp), len(comp)) >= 256:
                    finishes[strict_match(body)].add(comp)
                rows.append(flags)
                seen.add(key)
                pairs.append((warp, comp))
                parts = f.filename.split("/")
                if pack == "cream-of-the-crop":
                    category[parts[1]].append(flags)
                    subfolders["/".join(parts[1:-1])] += 1
                    if path:
                        path_groups[parts[1]][path] += 1
                elif pack == "butterchurn" and parts[-1][:-5] in with_base:
                    category["base"].append(flags)
            results[pack] = {
                "archive": f"https://codeload.github.com/{repo}/zip/{rev}",
                "raw": summary(rows),
                "byte_distinct": len(seen),
                "warp_with_comp": reuse(pairs),
                "comp_with_warp": reuse([(b, a) for a, b in pairs]),
                "only_comp_and_rating_vary": {
                    "at_least_2_finishes": sum(len(v) >= 2 for v in finishes.values()),
                    "at_least_3_finishes": sum(len(v) >= 3 for v in finishes.values()),
                    "most_finishes": max((len(v) for v in finishes.values()), default=0),
                },
                "path_point_programs": {
                    k: {"distinct": len(c), "largest_group": max(c.values())}
                    for k, c in sorted(path_groups.items())
                },
            }
            if category:
                results[pack]["subsets"] = {k: summary(v) for k, v in sorted(category.items())}
            if subfolders:
                results[pack]["folders"] = dict(subfolders.most_common())
    return {"packs": results, "byte_distinct_pooled": summary([row[0] for row in unique.values()])}


if __name__ == "__main__":
    print(json.dumps(survey(Path(sys.argv[1])), indent=2))
