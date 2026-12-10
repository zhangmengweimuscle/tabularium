"""Pack PNG files into a multi-size Windows .ico (PNG-compressed entries).

Usage:
    python tools/pack_ico.py docs/icons/tabularium.ico docs/icons \
        --sizes 16 20 24 32 40 48 64 128 256 --prefix tabularium-
"""
from __future__ import annotations

import argparse
import struct
from pathlib import Path


def build_ico(pngs: list[tuple[int, bytes]]) -> bytes:
    header = struct.pack("<HHH", 0, 1, len(pngs))
    offset = 6 + 16 * len(pngs)
    entries = []
    blobs = []
    for size, data in pngs:
        w = 0 if size >= 256 else size
        h = 0 if size >= 256 else size
        entries.append(
            struct.pack("<BBBBHHII", w, h, 0, 0, 1, 32, len(data), offset)
        )
        blobs.append(data)
        offset += len(data)
    return header + b"".join(entries) + b"".join(blobs)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("out", type=Path)
    ap.add_argument("src", type=Path)
    ap.add_argument("--sizes", type=int, nargs="+", required=True)
    ap.add_argument("--prefix", default="tabularium-")
    args = ap.parse_args()

    pngs: list[tuple[int, bytes]] = []
    for size in args.sizes:
        path = args.src / f"{args.prefix}{size}.png"
        data = path.read_bytes()
        if data[:8] != b"\x89PNG\r\n\x1a\n":
            raise SystemExit(f"not a png: {path}")
        pngs.append((size, data))

    args.out.write_bytes(build_ico(pngs))
    print(f"wrote {args.out} ({args.out.stat().st_size / 1024:.1f} KB, {len(pngs)} sizes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
