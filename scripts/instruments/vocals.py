"""Download just the excerpts of VocalSet 1.1, using its ZIP directory."""

import io
import struct
import subprocess
import zipfile
import zlib
from collections import defaultdict
from pathlib import Path

base = Path("build/v10")
url = "https://zenodo.org/records/1442513/files/VocalSet11.zip"
offset = 2075143579


def part(start, end, path):
    if not path.exists():
        subprocess.run(
            [
                "curl",
                "-fsSL",
                "--retry",
                "3",
                "--max-filesize",
                str(end - start + 1),
                "-r",
                f"{start}-{end}",
                url,
                "-o",
                str(path) + ".part",
            ],
            check=True,
        )
        Path(str(path) + ".part").replace(path)
    assert path.stat().st_size == end - start + 1
    return path.read_bytes()


z = zipfile.ZipFile(io.BytesIO(part(offset, 2077243578, base / "vocals.tail")))
singers = defaultdict(list)
for i in z.infolist():
    if (
        i.filename.endswith(".wav")
        and "/excerpts/" in i.filename
        and i.filename.startswith("FULL/")
    ):
        singers[i.filename.split("/")[1]].append(i)
for singer, songs in singers.items():
    a = offset + songs[0].header_offset
    b = offset + songs[-1].header_offset + songs[-1].compress_size + 220
    assert 0 < b - a < 20000000
    data = part(a, b, base / (singer + ".partzip"))
    for song in songs:
        pos = offset + song.header_offset - a
        assert data[pos : pos + 4] == b"PK\x03\x04"
        start = pos + 30 + sum(struct.unpack_from("<HH", data, pos + 26))
        wav = zlib.decompress(data[start : start + song.compress_size], -15)
        assert zlib.crc32(wav) == song.CRC
        path = base / "pool" / ("vocals_" + Path(song.filename).name)
        subprocess.run(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-y",
                "-i",
                "pipe:0",
                "-ac",
                "1",
                "-ar",
                "24000",
                str(path),
            ],
            input=wav,
            check=True,
        )
    print(singer, flush=True)
