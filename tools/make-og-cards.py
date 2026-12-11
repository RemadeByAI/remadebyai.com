#!/usr/bin/env python3
"""Makes a 1200 x 630 link-preview card for every listing: assets/og/<slug>.jpg

The card shows the app's name, what it replaces, its section, and its first screenshot, on the site's
dark panel colours. build.js uses the card as og:image / twitter:image when it exists (otherwise the
first screenshot). Cards are only remade when missing or older than projects.json or the screenshot.

    python3 tools/make-og-cards.py

Needs Pillow and the DejaVu Sans fonts (or set OG_FONT_DIR to a folder holding DejaVuSans*.ttf).
"""
import json, os, re, textwrap, unicodedata
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
OUT = os.path.join(ROOT, 'assets', 'og')
FONT_DIR = os.environ.get('OG_FONT_DIR', '/usr/share/fonts/truetype/dejavu')
W, H = 1200, 630
BG, PANEL, LINE, INK, MUTED, GREEN = '#0b110d', '#111813', '#28392d', '#eff8ef', '#acbcb0', '#8fbf6e'
font = lambda name, size: ImageFont.truetype(os.path.join(FONT_DIR, name), size)
BOLD, REG = 'DejaVuSans-Bold.ttf', 'DejaVuSans.ttf'

def slugify(text):  # same as slugify() in build.js
    t = unicodedata.normalize('NFKD', str(text).lower())
    t = ''.join(c for c in t if not unicodedata.combining(c)).replace('&', ' and ')
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')

def fit_lines(draw, text, name, size, width, max_lines):
    while size > 20:
        f = font(name, size)
        chars = max(8, int(width / (size * 0.56)))
        lines = textwrap.wrap(text, chars)
        if len(lines) <= max_lines and all(draw.textlength(l, font=f) <= width for l in lines):
            return f, lines
        size -= 4
    f = font(name, size)
    lines = textwrap.wrap(text, int(width / (size * 0.56)))[:max_lines]
    return f, lines

def card(app, shot):
    im = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((24, 24, W - 24, H - 24), 28, fill=PANEL, outline=LINE, width=2)
    text_w = 560 if shot else 1040
    d.text((68, 66), 'RemadeBy', font=font(BOLD, 30), fill=INK)
    d.text((68 + d.textlength('RemadeBy', font=font(BOLD, 30)), 66), 'AI', font=font(BOLD, 30), fill=GREEN)
    f, lines = fit_lines(d, app['name'], BOLD, 76, text_w, 2)
    y = 150
    for l in lines:
        d.text((68, y), l, font=f, fill=INK); y += int(f.size * 1.15)
    y += 14
    f2, lines2 = fit_lines(d, app['alternative'], REG, 36, text_w, 3)
    for l in lines2:
        d.text((68, y), l, font=f2, fill=MUTED); y += int(f2.size * 1.3)
    section = ('Game · ' + app['genres'][0]) if app.get('category') == 'Games' and app.get('genres') else app.get('category', '')
    tag = ' · '.join(x for x in [section, app.get('price', '')] if x)
    d.text((68, H - 100), tag, font=font(BOLD, 28), fill=GREEN)
    if shot:
        with Image.open(shot) as s:
            s = s.convert('RGB')
            box_w, box_h = 500, 520
            s.thumbnail((box_w, box_h), Image.LANCZOS)
            x = W - 64 - s.width; y0 = (H - s.height) // 2
            mask = Image.new('L', s.size, 0)
            ImageDraw.Draw(mask).rounded_rectangle((0, 0, s.width - 1, s.height - 1), 14, fill=255)
            d.rounded_rectangle((x - 2, y0 - 2, x + s.width + 1, y0 + s.height + 1), 16, outline=LINE, width=2)
            im.paste(s, (x, y0), mask)
    return im

def main():
    os.makedirs(OUT, exist_ok=True)
    data_file = os.path.join(ROOT, 'projects.json')
    apps = json.load(open(data_file, encoding='utf-8'))['projects']
    made = kept = 0
    for app in apps:
        slug = app.get('slug') or slugify(app.get('name', ''))
        shots = [s['src'] for s in app.get('screenshots', []) if s.get('src', '').startswith('/')]
        shot = None
        for src in shots[:1]:
            p = os.path.join(ROOT, src.lstrip('/'))
            thumb = os.path.join(os.path.dirname(p), 'thumb', os.path.basename(p))
            shot = thumb if os.path.exists(thumb) else p if os.path.exists(p) else None
        dst = os.path.join(OUT, slug + '.jpg')
        newest = max(os.path.getmtime(data_file), os.path.getmtime(shot) if shot else 0, os.path.getmtime(__file__))
        if os.path.exists(dst) and os.path.getmtime(dst) >= newest:
            kept += 1; continue
        card(app, shot).save(dst, 'JPEG', quality=80, optimize=True, progressive=True)
        made += 1
    print(f'Made {made} link-preview cards, kept {kept}.')

main()
