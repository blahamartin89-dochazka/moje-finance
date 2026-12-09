#!/usr/bin/env python3
"""Home-screen icon: a green budget ring on a dark tile."""

import math
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def pixel(size: int, x: float, y: float) -> tuple[int, int, int, int]:
    bg = (17, 19, 24)
    cx = (size - 1) / 2
    cy = (size - 1) / 2
    dx = x - cx
    dy = y - cy
    radius = math.hypot(dx, dy)
    ring = size * 0.30
    stroke = size * 0.062
    dist = abs(radius - ring)
    half = stroke / 2
    if dist >= half + 1.2:
        return (*bg, 255)
    angle = (math.atan2(dy, dx) + math.pi / 2) % (2 * math.pi)
    ink = (52, 199, 89) if angle / (2 * math.pi) < 0.62 else (58, 62, 72)
    coverage = max(0.0, min(1.0, (half + 0.8 - dist) / 1.6))
    return tuple(int(bg[i] * (1 - coverage) + ink[i] * coverage) for i in range(3)) + (255,)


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
