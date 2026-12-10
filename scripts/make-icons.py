#!/usr/bin/env python3
"""Home-screen icon: a white house on iOS blue."""

import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def pixel(size: int, x: float, y: float) -> tuple[int, int, int, int]:
    bg = (0, 122, 255)
    ink = (255, 255, 255)
    nx = x / size
    ny = y / size
    # Roof triangle and a square body, centered.
    roof = 0.22 <= nx <= 0.78 and 0.24 <= ny <= 0.50 and abs(nx - 0.5) <= (ny - 0.18) * 0.72
    body = 0.32 <= nx <= 0.68 and 0.46 <= ny <= 0.76
    door = 0.455 <= nx <= 0.545 and 0.58 <= ny <= 0.76
    if door:
        return (*bg, 255)
    if roof or body:
        return (*ink, 255)
    return (*bg, 255)


def write_png(path: Path, size: int) -> None:
    samples = 3
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        for x in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(samples):
                for sx in range(samples):
                    color = pixel(size, x + (sx + 0.5) / samples, y + (sy + 0.5) / samples)
                    for i in range(4):
                        acc[i] += color[i]
            count = samples * samples
            raw.extend(channel // count for channel in acc)
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)


def main() -> None:
    icons = ROOT / "public" / "icons"
    write_png(icons / "icon-192.png", 192)
    write_png(icons / "icon-512.png", 512)
    write_png(icons / "apple-touch-icon.png", 180)


if __name__ == "__main__":
    main()
