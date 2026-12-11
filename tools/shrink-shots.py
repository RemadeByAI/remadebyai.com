#!/usr/bin/env python3
"""Shrinks full-size app screenshots that are too big for the screenshot viewer.

Any assets/apps/<slug>/*.webp|png|jpg wider than 1600 px or over 250 KB is re-saved as WebP at
most 1600 px wide (quality 78), under the same name and format extension it already has. Thumbnails
(thumb/) and feature images are left alone. Run before `node build.js`:

    python3 tools/shrink-shots.py
"""
import os
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'apps')
MAX_W, MAX_BYTES, QUALITY = 1600, 250 * 1024, 78
done = saved = 0
for slug in sorted(os.listdir(ROOT)):
    folder = os.path.join(ROOT, slug)
    if not os.path.isdir(folder):
        continue
    for name in sorted(os.listdir(folder)):
        src = os.path.join(folder, name)
        if not os.path.isfile(src) or not name.lower().endswith('.webp') or name.startswith('feature'):
            continue
        before = os.path.getsize(src)
        with Image.open(src) as im:
            if im.width <= MAX_W and before <= MAX_BYTES:
                continue
            im.load()
            out = im.convert('RGBA' if 'A' in im.getbands() else 'RGB')
        if out.width > MAX_W:
            out = out.resize((MAX_W, round(out.height * MAX_W / out.width)), Image.LANCZOS)
        tmp = src + '.tmp'
        out.save(tmp, 'WEBP', quality=QUALITY, method=6)
        if os.path.getsize(tmp) < before:
            os.replace(tmp, src); done += 1; saved += before - os.path.getsize(src)
        else:
            os.remove(tmp)
print(f'Shrank {done} screenshots, saved {saved // 1024} KB.')
