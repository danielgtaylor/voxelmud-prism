"""Learn causal spectral masks and onset-sensitive activity from training stems only."""

import base64
import itertools
import sys
import time
from pathlib import Path

import numpy as np
import torch
from torch import nn

root = Path("build/v10")
torch.set_num_threads(4)
torch.manual_seed(718)
rng = np.random.default_rng(718)
length, batch = 52, 24
compact = "--compact" in sys.argv
width = 48 if compact else 96
mode = "lite" if compact else "full"


def model_name(step):
    return root / f"{mode}-{step}.txt"


# Each segment is independently sampled. No track names, BPM, stems or
# artist information are available to the predictor, even during training.
# Stable boundaries and weighted sampling keep long isolated vowels and
# repeated backing loops from dominating the short vocal phrases.
groups = []
for labels in [
    {"vocals": 2, "clean": 1, "rough": 1},
    {"drums": 1},
    {"bass": 1},
    {"guitar": 1},
    {"keys": 1, "piano": 2},
    {"other": 1},
]:
    tracks = []
    for tag, weight in labels.items():
        files = sorted((root / "cells").glob(tag + "_*.npy"))
        assert files, tag
        for path in files:
            n = weight
            if "_rift" in path.name:
                n = 3 if tag == "keys" else 4
            if tag == "rough" and "lyrics" in path.name:
                n = 2
            tracks.extend([np.load(path)] * n)
    # Draw only contiguous windows from a single track.
    cumulative = np.cumsum([0] + [len(x) for x in tracks])
    possible = [
        np.arange(i, j - round((length - 1) * 1.25))
        for i, j in itertools.pairwise(cumulative)
    ]
    groups.append((np.concatenate(tracks), np.concatenate(possible)))
    print(labels, len(tracks), len(groups[-1][1]), flush=True)
steps = 7500 if compact else 12000
bins = np.linspace(0, 1, 56, dtype="f")
t = np.arange(length)


def sample():
    # Spectral augmentation and changing lineups. Often one instrument
    # comes in or drops out in the middle, with other parts uninterrupted.
    mixed = np.zeros((batch, length, 56), "f")
    energies = []
    layers = []
    # A subset of the batch contains identical backing with one part removed.
    target = rng.integers(5, size=8)
    spacing = rng.choice([1.0, 1.0, 1.25], size=(batch, 1))
    offsets = np.rint(t * spacing).astype(int)
    for part, (pool, starts) in enumerate(groups):
        start = rng.choice(starts, size=(batch, 1))
        # Browser and native snapshots are 16 and 20 ms apart.
        x = pool[start + offsets]
        # Include diffuse reflections and doubled vocals. Avoid relying
        # on the dry singer recordings to identify a lead.
        if part == 0:
            x[:, 4:] += x[:, :-4] * rng.uniform(0, 0.2, (batch, 1, 1))
            x[:, 10:] += x[:, :-10] * rng.uniform(0, 0.09, (batch, 1, 1))
            x += pool[rng.choice(starts, size=(batch, 1)) + offsets] * rng.choice(
                [0, 0, 0, 0.06], (batch, 1, 1)
            )
        gain = rng.uniform(-12, 4, (batch, 1, 1))
        curve = rng.uniform(-4.5, 4.5, (batch, 3, 1)).astype("f")
        eq = np.where(
            bins < 0.5,
            curve[:, 0:1] * (1 - 2 * bins) + curve[:, 1:2] * 2 * bins,
            curve[:, 1:2] * (2 - 2 * bins) + curve[:, 2:] * (2 * bins - 1),
        )
        x *= np.power(10, (eq + gain.astype("f")) * 0.1)
        event = rng.random((batch, 1)) * [0.99, 1.08, 0.93, 1.3, 1.23, 1.05][part]
        switch = rng.integers(8, length - 3, size=(batch, 1))
        x *= (
            (event < 0.44)
            | ((event < 0.61) & (t >= switch))
            | ((event >= 0.61) & (event < 0.76) & (t < switch))
        )[:, :, None]
        # Mixes at a boundary still have the previous audio in the FFT.
        # Include partial entrances to teach recognition during the attack.
        idx = np.arange(batch)
        before, after = x[idx, switch[:, 0] - 1], x[idx, switch[:, 0]]
        x[idx, switch[:, 0] - 1] = 0.90 * before + 0.10 * after
        x[idx, switch[:, 0]] = 0.13 * before + 0.87 * after
        if part < 5:
            x[:8] = x[8:16] * (target[:, None, None] != part)
        else:
            x[:8] = x[8:16]
        layers.append(x)
        mixed += x
        energies.append(x.sum(2))
    layers = np.stack(layers, axis=1)
    shares = layers / (mixed[:, None] + 1e-13)
    # Perceptual weighting retains quiet harmonics without chasing silence.
    weight = (mixed / (mixed.max(-1, keepdims=True) + 1e-10)) ** 0.3
    total = mixed.sum(2)
    # Simulate changing overall gain and different mic responses.
    # Add a smooth random response, including occasional low/high loss.
    # Softer and narrower mixes alongside unaltered spectra.
    low = rng.uniform(-12, 3, (batch, 1, 1)).astype("f")
    hi = rng.uniform(-16, 4, (batch, 1, 1)).astype("f")
    low[:8] = low[8:16]
    hi[:8] = hi[8:16]
    mixed *= np.power(
        10, (low * np.maximum(0, 1 - 6 * bins) + hi * np.maximum(0, 6 * bins - 5)) * 0.1
    )
    tilt = rng.uniform(-7, 7, (batch, 1, 1)).astype("f")
    tilt[:8] = tilt[8:16]
    mixed *= np.power(10, tilt * (bins - 0.5) * 0.1)
    floor = np.maximum(
        1e-12,
        total.max(1, keepdims=True) * np.power(10, rng.uniform(-9, -5.7, (batch, 1))),
    )
    mixed += floor[:, :, None] * rng.random(mixed.shape, dtype=np.float32)

    def recent(x, rate):
        # Peak with a short exponential tail.
        factor = np.power(np.float32(rate), t.astype("f"))
        return np.maximum.accumulate(x / factor, axis=-1) * factor

    # The two sides of a mute pair inherit the same sampling interval.
    spacing[:8] = spacing[8:16]
    ref = recent(mixed.sum(2), np.exp(-spacing * 0.016 / 0.14).astype("f"))
    x = (
        np.maximum(np.log10(mixed / (ref[:, :, None] + 1e-13) + 1e-9) * 10, -72) + 30
    ) / 16
    # An active part is strong in the recent mix. Let drum strikes
    # decay slightly faster than the melodic parts.
    y = np.stack(
        [recent(v, 0.71 if i == 1 else 0.77) for i, v in enumerate(energies[:5])],
        axis=1,
    )
    ratio = y / (recent(total, 0.88)[:, None, :] + 0.0005)
    y = np.clip((10 * np.log10(ratio + 1e-9) + 23) / 11, 0, 1)
    return (
        torch.from_numpy(x.transpose(0, 2, 1).copy()),
        torch.from_numpy(y),
        torch.from_numpy(shares.transpose(0, 1, 3, 2).copy()),
        torch.from_numpy(weight.transpose(0, 2, 1).copy()),
    )


class Causal(nn.Module):
    def __init__(self, cin, d, size):
        super().__init__()
        self.conv = nn.Conv1d(cin, size, 3, dilation=d, bias=False)
        self.bn = nn.BatchNorm1d(size)
        self.pad = 2 * d
        self.drop = nn.Dropout(0.03)

    def forward(self, x):
        z = self.bn(self.conv(nn.functional.pad(x, (self.pad, 0))))
        if self.pad >= 4:
            z = z + 0.60 * x
        return self.drop(torch.relu(z))


def create(size):
    return nn.Sequential(
        *[Causal(size if i else 56, d, size) for i, d in enumerate([1, 1, 2, 4, 8])],
        nn.Conv1d(size, 5 + 6 * 56, 1),
    )


net = create(width)
if compact:
    teacher = create(96)
    teacher.load_state_dict(torch.load(root / "teacher.pt", weights_only=True))
    teacher.eval().requires_grad_(False)

opt = torch.optim.AdamW(net.parameters(), lr=0.002)
schedule = torch.optim.lr_scheduler.OneCycleLR(
    opt, max_lr=0.003, total_steps=steps, pct_start=0.09
)


def export(it):
    # Fold normalization into conv, store symmetric signed 8-bit
    # coefficients per filter, followed by float32 bias and scale.
    blob = bytearray()
    for layer in net:
        if isinstance(layer, Causal):
            bn = layer.bn
            f = bn.weight / (bn.running_var + bn.eps).sqrt()
            bias = bn.bias - bn.running_mean * f
            w = layer.conv.weight * f[:, None, None]
        else:
            w, bias = layer.weight, layer.bias
        w = w.transpose(1, 2).flatten(1)
        scale = w.abs().amax(1) / 127
        blob.extend(bias.detach().numpy().astype("<f4").tobytes())
        blob.extend(scale.detach().numpy().astype("<f4").tobytes())
        blob.extend(
            torch.round(w / scale[:, None]).detach().numpy().astype("i1").tobytes()
        )
    model_name(it).write_text(base64.b64encode(blob).decode())


start = time.time()
for it in range(1, steps + 1):
    x, y, shares, weight = sample()
    result = net(x)
    logits = result[:, :5]
    mask = result[:, 5:].reshape(batch, 6, 56, length)
    if compact:
        # Distill the full model alongside the true energy shares.
        with torch.no_grad():
            ref = teacher(x)
            soft = ref[:, 5:].reshape_as(mask).softmax(dim=1)
            shares.lerp_(soft, 0.28)
            y.lerp_(ref[:, :5].sigmoid(), 0.20)
    ce = -(shares * mask.log_softmax(dim=1)).sum(1)
    # Ignore warm-up. At t=32 all five convolutions see real history.
    # Keep a small loss on early frames for rapid cold-start response.
    context = torch.ones(length)
    context[:4] = 0
    context[4:28] = 0.5
    loss = (ce * weight * context).mean() * 3.5
    # Emphasize correct entry timing when a previously quiet part returns.
    sharp = torch.relu(y[:, :, 4:] - y[:, :, 1:-3])
    loss += nn.functional.binary_cross_entropy_with_logits(
        logits[:, :, 4:], y[:, :, 4:], weight=(1 + 2.7 * sharp) * context[4:]
    )
    delta = logits[8:16, :, 8:] - logits[:8, :, 8:]
    relevant = (y[8:16, :, 8:] - y[:8, :, 8:]) > 0.65
    loss = loss + 0.35 * (torch.relu(2.5 - delta) * relevant).sum() / (
        relevant.sum() + 1
    )
    opt.zero_grad(set_to_none=True)
    loss.backward()
    opt.step()
    schedule.step()
    if it % 100 == 0 or it == 10:
        print(it, round(loss.item(), 4), round(time.time() - start, 2), flush=True)
    if it % 500 == 0 or it == steps:
        export(it)

if not compact:
    torch.save(net.state_dict(), root / "teacher.pt")
