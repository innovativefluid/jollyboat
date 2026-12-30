#!/usr/bin/env python3
"""Regenerates every icon from the pixel maps in build/pixel/ (needs Pillow).

- build/pixel/icon-32.txt  the jolly boat (sail, hull, water) on a 28 px grid inside a 32 px lcd glass
- build/pixel/icon-16.txt  a simplified boat for 16 and 24 px
- build/pixel/tray-32.txt  the tray mark (same boat; muted/deafened cuts and the unread dot are drawn here)

Legend: '#' ink, 'g' dim, 'w' spark, '.' glass. Colours are the lcd scheme from the design spec.
The app icon and the pixel tray sets are scaled nearest-neighbour, by whole steps; nothing is
ever smoothed. 16 to 36 px (the windows tray and taskbar at 100 to 150 %) are drawn for
themselves (small_boat): half of the big one's pixels would be half a boat.

The tray has one set per theme, each from the theme's dark scheme (resources/tray/<set>/):
- lcd       the Jollyboat theme: the pixel boat in the lcd's dark colours
- sharkord  Sharkord itself (and custom css): the same pixel boat in Sharkord's dark greys, its
            green for talking and its red for a muted mic
- retro     the Retro theme: the pixel boat in a dark purple window with a hot pink frame
- sky       the Pixel Sky theme: the pixel boat on a night panel under a few stars, the sail
            star-white at rest and the warm focus light while you talk
- water     the Water theme: a smooth glass tile of deep water with a glass boat on two waves,
            drawn at 8x and scaled down for every size (not pixel art)
- wanted    the Wanted theme: a boat of brush strokes on a patch of ink with torn edges, the
            hull in yellow paint, three red slashes for water; the sail goes green while you talk
States: normal, voice (in a call: the sail hollow), talking (the sail lit / full of water),
muted (a bar across), deafened (a cross), each also -unread (a dot / bubble top left), and
overlay-unread (the mark on windows' taskbar button; .ico only).
"""
import io
import struct
from pathlib import Path

import math
import random

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BG = (0xA6, 0xB0, 0x8A, 255)
FG = (0x1A, 0x22, 0x1C, 255)
DIM = (0x46, 0x50, 0x3E, 255)
SPARK = (0xEC, 0xF4, 0xD4, 255)
CLEAR = (0, 0, 0, 0)
INK = {'#': FG, 'g': DIM, 'w': SPARK}

# every size windows asks for between 100 and 200 %: the tray's 16 to 32, the taskbar's 24 to 48,
# the unread mark on a taskbar button 16 to 32
TRAY_SIZES = (16, 20, 24, 32, 40, 48, 64)
APP_SIZES = (16, 20, 24, 30, 32, 36, 48, 64, 128, 256)
OVERLAY_SIZES = (16, 20, 24, 32)


def rrect(px, x0, y0, x1, y1, r, c):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            dx = max(x0 + r - x, 0, x - (x1 - r))
            dy = max(y0 + r - y, 0, y - (y1 - r))
            if dx * dx + dy * dy <= r * r + r:
                px[x, y] = c


def glass(size, border, radius, inner):
    img = Image.new('RGBA', (size, size), CLEAR)
    px = img.load()
    rrect(px, 0, 0, size - 1, size - 1, radius, FG)
    rrect(px, border, border, size - 1 - border, size - 1 - border, inner, BG)
    return img


def stamp(img, mapfile, off):
    px = img.load()
    rows = [r for r in (ROOT / 'build' / 'pixel' / mapfile).read_text().split('\n') if r]
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in INK:
                px[off + x, off + y] = INK[ch]
    return img


def nearest(img, size):
    return img.resize((size, size), Image.NEAREST)


# the boat at the sizes between, in the maps' letters: where the mast stands, how many rows the sail
# has, the mast's rows under it, the hull's rows inside its outline, the rows of the waves
SMALL = {
    16: dict(mast=6, sail=5, gap=0, inner=1, waves=(13,)),
    20: dict(mast=8, sail=7, gap=1, inner=2, waves=(17,)),
    24: dict(mast=10, sail=10, gap=1, inner=3, waves=(21,)),
    30: dict(mast=12, sail=13, gap=1, inner=4, waves=(26,)),
    36: dict(mast=15, sail=16, gap=2, inner=5, waves=(31, 33)),
}


def small_boat(n):
    m = SMALL[n]
    rows = [['.'] * n for _ in range(n)]

    def put(y, x, text):
        for i, ch in enumerate(text):
            if x + i < n - 1:
                rows[y][x + i] = ch

    y = 2
    put(y, m['mast'], '#')
    for k in range(m['sail']):
        y += 1
        put(y, m['mast'], '#' + 'w' * k + '#')
    y += 1
    put(y, m['mast'], '#' * (m['sail'] + 2))
    for _ in range(m['gap']):
        y += 1
        put(y, m['mast'], '#')
    y += 1
    put(y, 2, '#' * (n - 4))
    for k in range(m['inner']):
        y += 1
        put(y, 3 + k, '#' + 'g' * (n - 8 - 2 * k) + '#')
    y += 1
    put(y, 3 + m['inner'], '#' * (n - 6 - 2 * m['inner']))
    for k, y in enumerate(m['waves']):
        for x in range(2 + 2 * k, n - 3, 3 if n == 16 else 4):
            put(y, x, '##')
    return [''.join(r) for r in rows]


def ico(frames, path):
    data = b''
    entries = b''
    offset = 6 + 16 * len(frames)
    for im in frames:
        buf = io.BytesIO()
        im.save(buf, 'PNG')
        png = buf.getvalue()
        w, h = im.size
        entries += struct.pack('<BBBBHHII', w % 256, h % 256, 0, 0, 1, 32, len(png), offset)
        data += png
        offset += len(png)
    path.write_bytes(struct.pack('<HHH', 0, 1, len(frames)) + entries + data)


# ---- tray: the pixel sets -------------------------------------------------------------------------

def hexc(h, a=255):
    return (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16), a)


# frame + boat outline (ink), the glass inside (bg), the hull (hull), the sail at rest / in a call
# while talking (sail / talk), the bar of a muted mic (cut), the unread dot and the ring that
# separates it (dot / ring)
PIXEL_SETS = {
    # the lcd's dark scheme (theme.css [data-theme=dark]): the sail at rest in the dim ink, lit
    # in the spark colour while you talk
    'lcd': dict(bg=hexc('#18201c'), ink=hexc('#c4d6a6'), hull=hexc('#5e6c52'), sail=hexc('#94a47e'), talk=hexc('#ecf8ce'),
                cut=hexc('#ecf8ce'), dot=hexc('#ecf8ce'), ring=hexc('#18201c')),
    # sharkord's dark theme (neutral greys: card #171717, foreground #fafafa, muted #a1a1a1), the
    # green of its speaking glow and the red of its muted mic
    # the retro look's dark scheme: a dark purple window with a hot pink frame, the sail pale pink
    # at rest and hot pink while you talk, square corners like an old window
    'retro': dict(bg=hexc('#2a1838'), ink=hexc('#ff8fcf'), hull=hexc('#8a3f86'), sail=hexc('#ffd6ee'), talk=hexc('#ff3fa4'),
                  cut=hexc('#ffe066'), dot=hexc('#ffe066'), ring=hexc('#1c1029'), radius=2),
    # Retro green's dark scheme: a dark teal window with a mint frame, the sail pale mint at rest
    # and bright green while you talk
    # Retro in grey: a charcoal window with a silver frame, the sail white at rest and blue while
    # you talk (the classic selection blue)
    'retro-grey': dict(bg=hexc('#2a2a2e'), ink=hexc('#c8c8cc'), hull=hexc('#6e6e74'), sail=hexc('#f0f0f0'), talk=hexc('#3a8ee6'),
                       cut=hexc('#ffd84d'), dot=hexc('#ffd84d'), ring=hexc('#0a0a0c'), radius=2),
    'retro-green': dict(bg=hexc('#10292b'), ink=hexc('#6fe3b4'), hull=hexc('#2f7d76'), sail=hexc('#d6fff0'), talk=hexc('#2fd08e'),
                        cut=hexc('#ffd84d'), dot=hexc('#ffd84d'), ring=hexc('#06161a'), radius=2),
    # the pixel sky's night: the boat on a night panel (radius 6, its edge the frame), a sparkle
    # and two stars in the free top right, the sail star-white, warm while you talk
    'sky': dict(bg=hexc('#141a4a'), ink=hexc('#b9c0ff'), hull=hexc('#5d66c6'), sail=hexc('#fff6d8'), talk=hexc('#ffd35c'),
                cut=hexc('#ffd35c'), dot=hexc('#ffd35c'), ring=hexc('#070920'), radius=6,
                stars=[(25, 6, '#fff6d8'), (24, 6, '#9fb0ff'), (26, 6, '#9fb0ff'), (25, 5, '#9fb0ff'), (25, 7, '#9fb0ff'),
                       (29, 10, '#b9c0ff'), (20, 3, '#7d86d8')]),
    # pixel sky in its sunset palette: dusk plum, coral and amber
    'sky-sunset': dict(bg=hexc('#2b1242'), ink=hexc('#ffd2bc'), hull=hexc('#a8396a'), sail=hexc('#ffe6c8'), talk=hexc('#ffb04a'),
                       cut=hexc('#ffb04a'), dot=hexc('#ffb04a'), ring=hexc('#100a2c'), radius=6,
                       stars=[(25, 6, '#ffe6c8'), (24, 6, '#d8b8ff'), (26, 6, '#d8b8ff'), (25, 5, '#d8b8ff'), (25, 7, '#d8b8ff'),
                              (29, 10, '#ffd2bc'), (20, 3, '#9a7ad0')]),
    'sharkord': dict(bg=hexc('#171717'), ink=hexc('#e5e5e5'), hull=hexc('#525252'), sail=hexc('#fafafa'), talk=hexc('#86efac'),
                     cut=hexc('#ef4444'), dot=hexc('#fafafa'), ring=hexc('#0a0a0a')),
}


def tray_pixel(out, c):
    out.mkdir(parents=True, exist_ok=True)

    def fin(n=32):
        img = Image.new('RGBA', (n, n), CLEAR)
        px = img.load()
        r = round(c.get('radius', 6) * (0.6 if n < 30 else 1))
        rrect(px, 0, 0, n - 1, n - 1, r, c['ink'])
        rrect(px, 1, 1, n - 2, n - 2, max(0, r - 1), c['bg'])
        for k, (x, y, col) in enumerate(c.get('stars', [])):
            # (small: the sparkle without its rays, and the two stars)
            if n >= 30 or k in (0, 5, 6):
                px[x * n // 32, y * n // 32] = hexc(col)
        ink = {'#': c['ink'], 'g': c['hull'], 'w': c['sail']}
        rows = small_boat(n) if n in SMALL else [r for r in (ROOT / 'build' / 'pixel' / 'tray-32.txt').read_text().split('\n') if r]
        for y, row in enumerate(rows):
            for x, ch in enumerate(row):
                if ch in ink:
                    px[x, y] = ink[ch]
        return img

    def slash(img, d):
        # a bold bar corner to corner with a glass-coloured outline, so it reads over anything
        px = img.load()
        n = img.width
        edge = 2 if n == 32 else 1
        for reach, colour in (({32: (-3, 3), 24: (-2, 2)}.get(n, (-1, 2)), c['bg']), ({32: (-1, 1), 24: (-1, 1)}.get(n, (0, 1)), c['cut'])):
            for t in range(n // 8, n - n // 8):
                x, y = t, (t if d == 1 else n - 1 - t)
                for k in range(reach[0], reach[1] + 1):
                    for (xx, yy) in ((x + k, y), (x, y + k * d)):
                        if edge <= xx < n - edge and edge <= yy < n - edge:
                            px[xx, yy] = colour
        return img

    def dot(img):
        # unread: a bright dot with a ring of the dark in the empty top-left corner
        px = img.load()
        n = img.width
        at, inside, ring = {16: (3.5, 3, 11), 20: (4.5, 7, 15), 24: (5, 6, 17), 32: (7, 13, 25)}[n]
        for y in range(1, 14):
            for x in range(1, 14):
                r2 = (x - at) ** 2 + (y - at) ** 2
                if r2 <= inside:
                    px[x, y] = c['dot']
                elif r2 <= ring:
                    px[x, y] = c['ring']
        return img

    def sail(img, colour):
        px = img.load()
        for y in range(img.height):
            for x in range(img.width):
                if px[x, y] == c['sail']:
                    px[x, y] = colour
        return img

    variants = {
        'normal': lambda i: i,
        'voice': lambda i: sail(i, c['bg']),
        'talking': lambda i: sail(i, c['talk']),
        'muted': lambda i: slash(sail(i, c['bg']), 1),
        'deafened': lambda i: slash(slash(sail(i, c['bg']), 1), -1),
    }
    for name, f in variants.items():
        for suffix, g in (('', lambda i: i), ('-unread', dot)):
            at = {n: g(f(fin(n))) for n in (16, 20, 24, 32)}
            at[32].save(out / f'{name}{suffix}.png')
            ico([at[16], at[20], at[24], at[32], nearest(at[20], 40), nearest(at[24], 48), nearest(at[32], 64)], out / f'{name}{suffix}.ico')

    # the app's own icon in this set (the taskbar, the dock, the window): the plain boat, 8x
    # (not for lcd: the Jollyboat theme keeps the app's own icon, resources/icon.png)
    if out.name != 'lcd':
        app = fin()
        nearest(app, 256).save(out / 'app.png')
        ico([fin(16), fin(20), fin(24), fin(30), app, fin(36), nearest(fin(20), 40), nearest(fin(24), 48), nearest(app, 64), nearest(app, 128), nearest(app, 256)], out / 'app.ico')

    def overlay(n):
        img = Image.new('RGBA', (n, n), CLEAR)
        px = img.load()
        m = (n - 1) / 2
        for y in range(n):
            for x in range(n):
                r = math.hypot(x - m, y - m)
                if r <= n * 0.34:
                    px[x, y] = c['dot']
                elif r <= n * 0.48:
                    px[x, y] = c['ring']
        return img
    ico([overlay(n) for n in OVERLAY_SIZES], out / 'overlay-unread.ico')


# ---- tray: the water set --------------------------------------------------------------------------
# drawn in a 32-unit square (the pixel map's grid), at 8x the target size, then scaled down with
# lanczos. at 16 px the thin parts (mast, outlines) keep at least one pixel.

# one set per palette of the water theme, all from its dark scheme: top and bottom of the pool,
# the glass's rim, the water (light, deep), the white bits, the unread bubble's glow, the mute
# bars, the dark rings, and the sail full of water while you talk (top, bottom)
WATER_SETS = {
    'water': dict(top=hexc('#14497d'), bot=hexc('#031428'), edge=hexc('#8fd8ff'), liq_a=hexc('#4fcfff'), liq_b=hexc('#0a48a6'),
                  spark=hexc('#e8fbff'), glow=hexc('#3fd4ff'), warm=hexc('#ff6b7d'), dark=hexc('#020c1a'), talk=(hexc('#b8f2ff'), hexc('#16a4ec'))),
    'water-pink': dict(top=hexc('#7a1a55'), bot=hexc('#1c0414'), edge=hexc('#ff9fd4'), liq_a=hexc('#ff7fc8'), liq_b=hexc('#a8166a'),
                       spark=hexc('#fff0f8'), glow=hexc('#ff5fbf'), warm=hexc('#ffd84d'), dark=hexc('#14020d'), talk=(hexc('#ffd0ea'), hexc('#e8338d'))),
    'water-mono': dict(top=hexc('#4a4a4a'), bot=hexc('#050505'), edge=hexc('#e0e0e0'), liq_a=hexc('#d8d8d8'), liq_b=hexc('#6a6a6a'),
                       spark=hexc('#ffffff'), glow=hexc('#ffffff'), warm=hexc('#ff6b7d'), dark=hexc('#000000'), talk=(hexc('#ffffff'), hexc('#4a4a4a'))),
    # christmas, glass like the water's (frutiger jolly): pine green with red water, black and
    # gold, a night of snow blue with ice
    'christmas': dict(top=hexc('#1f6b2a'), bot=hexc('#03200b'), edge=hexc('#ffd86a'), liq_a=hexc('#ff6a52'), liq_b=hexc('#a80e0a'),
                      spark=hexc('#fff6d8'), glow=hexc('#ffd86a'), warm=hexc('#ffd86a'), dark=hexc('#021406'), talk=(hexc('#ffe9a0'), hexc('#e2a82c'))),
    'christmas-gold': dict(top=hexc('#5a3a0c'), bot=hexc('#070401'), edge=hexc('#ffe39a'), liq_a=hexc('#ffe39a'), liq_b=hexc('#b07a1c'),
                           spark=hexc('#fffbe8'), glow=hexc('#ffd36a'), warm=hexc('#ff6a52'), dark=hexc('#050300'), talk=(hexc('#fff6d8'), hexc('#e2a82c'))),
    'christmas-snow': dict(top=hexc('#2a62c8'), bot=hexc('#04113a'), edge=hexc('#e4f4ff'), liq_a=hexc('#e4f7ff'), liq_b=hexc('#4fa8ec'),
                           spark=hexc('#ffffff'), glow=hexc('#9fd0ff'), warm=hexc('#ff6a52'), dark=hexc('#020a24'), talk=(hexc('#ffffff'), hexc('#7fc0f4'))),
}

HULL = [(2.2, 17.0), (26.6, 17.0), (26.2, 19.8), (24.4, 22.6), (7.4, 22.6)]
SAIL = [(15.2, 2.8), (24.2, 12.6), (23.4, 14.4), (15.2, 14.6)]


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(4))


def vgradient(size, top, bottom, y0=0.0, y1=1.0):
    g = Image.new('RGBA', (1, 256))
    for y in range(256):
        t = min(1.0, max(0.0, (y / 255 - y0) / max(1e-6, y1 - y0)))
        g.putpixel((0, y), lerp(top, bottom, t))
    return g.resize(size, Image.BILINEAR)


def shape_mask(size, draw_fn):
    m = Image.new('L', size, 0)
    draw_fn(ImageDraw.Draw(m))
    return m


def water_icon(n, state, unread, C):
    W_DEEP_TOP, W_DEEP_BOT, W_EDGE, W_LIQ_A, W_LIQ_B = C['top'], C['bot'], C['edge'], C['liq_a'], C['liq_b']
    W_SPARK, W_GLOW, W_WARM, W_DARK = C['spark'], C['glow'], C['warm'], C['dark']
    ss = 8
    S = n * ss
    u = S / 32.0  # px per unit at the supersampled size
    thin = max(1.0, 32.0 / n * 0.5)  # outlines: never under a pixel at the target size

    def P(pts, dx=0.0, dy=0.0):
        return [((x + dx) * u, (y + dy) * u) for (x, y) in pts]

    def W(units, min_px=1.0):
        return max(units * u, min_px * ss)

    img = Image.new('RGBA', (S, S), CLEAR)

    # the tile: deep water under glass, a rim of light, a gloss cap
    tile = shape_mask((S, S), lambda d: d.rounded_rectangle([0.4 * u, 0.4 * u, S - 0.4 * u, S - 0.4 * u], radius=7 * u, fill=255))
    img.paste(vgradient((S, S), W_DEEP_TOP, W_DEEP_BOT), (0, 0), tile)
    cap = Image.new('RGBA', (S, S), CLEAR)
    capg = vgradient((S, S), (255, 255, 255, 70), (255, 255, 255, 0), 0.0, 0.42)
    capm = shape_mask((S, S), lambda d: d.rounded_rectangle([1.4 * u, 1.2 * u, S - 1.4 * u, 15 * u], radius=6 * u, fill=255))
    cap.paste(capg, (0, 0), capm)
    img = Image.alpha_composite(img, cap)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0.4 * u, 0.4 * u, S - 0.4 * u, S - 0.4 * u], radius=7 * u, outline=W_EDGE[:3] + (190,), width=int(W(1.0)))

    # two waves of water along the bottom
    for k, (y, a) in enumerate(((26.2, 255), (29.0, 170))):
        pts = []
        for i in range(0, 65):
            x = 1.5 + i * 29.0 / 64
            pts.append((x * u, (y + 0.9 * math.sin(x * 0.55 + k * 1.7)) * u))
        d.line(pts, fill=W_LIQ_A[:3] + (a,), width=int(W(1.5 - 0.3 * k)), joint='curve')

    # the hull: glass holding water, a bright edge
    hull = shape_mask((S, S), lambda m: m.polygon(P(HULL, 0, 0.6), fill=255))
    img.paste(vgradient((S, S), W_LIQ_A, W_LIQ_B, 17.6 / 32, 23.2 / 32), (0, 0), hull)
    d = ImageDraw.Draw(img)
    d.polygon(P(HULL, 0, 0.6), outline=W_SPARK, width=int(W(0.9)))

    # the mast
    d.line([(14.6 * u, 2.6 * u), (14.6 * u, 17.6 * u)], fill=W_SPARK, width=int(W(1.1)))

    # the sail: white glass at rest, empty glass in a call, full of bright water while you talk
    sail_pts = P(SAIL, 0.6, 0)
    if state == 'talking':
        sm = shape_mask((S, S), lambda m: m.polygon(sail_pts, fill=255))
        img.paste(vgradient((S, S), C['talk'][0], C['talk'][1], 3 / 32, 14.6 / 32), (0, 0), sm)
        d = ImageDraw.Draw(img)
        d.polygon(sail_pts, outline=W_SPARK, width=int(W(0.9)))
    elif state == 'normal':
        d.polygon(sail_pts, fill=W_SPARK, outline=W_SPARK)
    else:
        d.polygon(sail_pts, outline=W_SPARK, width=int(W(1.3, 1.0)))

    # muted: a warm bar across; deafened: two
    def bar(a, b):
        for w, col in ((W(4.6, 3.0), W_DARK), (W(2.4, 1.6), W_WARM)):
            d.line([(a[0] * u, a[1] * u), (b[0] * u, b[1] * u)], fill=col, width=int(w))
            for (x, y) in (a, b):
                r = w / 2
                d.ellipse([x * u - r, y * u - r, x * u + r, y * u + r], fill=col)
    if state in ('muted', 'deafened'):
        bar((5.0, 5.0), (27.0, 27.0))
    if state == 'deafened':
        bar((5.0, 27.0), (27.0, 5.0))

    # unread: an air bubble in the top-left corner, lit, with a dark ring around it
    if unread:
        cx, cy = 7.0 * u, 7.0 * u
        for r, col in ((6.4, W_DARK), (5.3, W_GLOW), (4.2, W_SPARK)):
            d.ellipse([cx - r * u, cy - r * u, cx + r * u, cy + r * u], fill=col)
        hr = 1.3 * u
        d.ellipse([cx - 2.0 * u - hr, cy - 2.0 * u - hr, cx - 2.0 * u + hr, cy - 2.0 * u + hr], fill=(255, 255, 255, 255))

    return img.resize((n, n), Image.LANCZOS)


def tray_water(out, C):
    W_GLOW, W_SPARK, W_DARK = C['glow'], C['spark'], C['dark']
    out.mkdir(parents=True, exist_ok=True)
    for name in ('normal', 'voice', 'talking', 'muted', 'deafened'):
        for suffix, unread in (('', False), ('-unread', True)):
            big = water_icon(32, name, unread, C)
            big.save(out / f'{name}{suffix}.png')
            ico([water_icon(n, name, unread, C) for n in TRAY_SIZES], out / f'{name}{suffix}.ico')
    # the app's own icon in this set (the taskbar, the dock, the window), drawn at each size
    water_icon(256, 'normal', False, C).save(out / 'app.png')
    ico([water_icon(n, 'normal', False, C) for n in APP_SIZES], out / 'app.ico')
    # the taskbar overlay: the bubble alone
    ss = 8
    S = 16 * ss
    o = Image.new('RGBA', (S, S), CLEAR)
    d = ImageDraw.Draw(o)
    for r, col in ((7.6, W_DARK), (6.2, W_GLOW), (4.8, W_SPARK)):
        d.ellipse([S / 2 - r * ss, S / 2 - r * ss, S / 2 + r * ss, S / 2 + r * ss], fill=col)
    d.ellipse([S / 2 - 3.6 * ss, S / 2 - 3.6 * ss, S / 2 - 1.2 * ss, S / 2 - 1.2 * ss], fill=(255, 255, 255, 255))
    ico([o.resize((n, n), Image.LANCZOS) for n in OVERLAY_SIZES], out / 'overlay-unread.ico')


# ---- tray: the wanted set ------------------------------------------------------------------------
# brush strokes on ink, drawn like the water's: at 8x in a 32-unit square, then scaled down

W_INK, W_BONE, W_SUN, W_SUNLO = hexc('#0a0805'), hexc('#f6ecd2'), hexc('#ffd84a'), hexc('#d08a00')
W_BLOOD, W_ACID, W_ACIDLO = hexc('#e8370d'), hexc('#c4ff52'), hexc('#7fce0a')


def wanted_icon(n, state, unread):
    ss = 8
    S = n * ss
    u = S / 32.0
    R = random.Random(7)

    def P(pts):
        return [(x * u, y * u) for (x, y) in pts]

    img = Image.new('RGBA', (S, S), CLEAR)
    d = ImageDraw.Draw(img)
    # the patch: a leaning square, its edges torn (a little less where a pixel is big)
    rough = 0.75 if n >= 24 else 0.35
    corners = [(2.6, 1.2), (31.0, 1.2), (29.4, 30.8), (1.0, 30.8)]
    edge = []
    for i in range(4):
        (x0, y0), (x1, y1) = corners[i], corners[(i + 1) % 4]
        for k in range(14):
            t = k / 14
            edge.append((x0 + (x1 - x0) * t + R.uniform(-rough, rough), y0 + (y1 - y0) * t + R.uniform(-rough, rough)))
    d.polygon(P(edge), fill=W_INK)

    # water: three quick slashes
    for (x0, y0, x1, y1, w) in ((4.0, 27.6, 27.6, 25.8, 2.0), (9.0, 29.6, 25.0, 28.6, 1.3)) if n >= 24 else ((4.0, 28.0, 27.6, 26.6, 2.6),):
        m = ((x0 + x1) / 2, (y0 + y1) / 2)
        d.polygon(P([(x0, y0), (m[0], m[1] - w / 2), (x1, y1), (m[0], m[1] + w / 2)]), fill=W_BLOOD)

    def paint(pts, top, bottom, y0, y1):
        m = shape_mask((S, S), lambda k: k.polygon(P(pts), fill=255))
        img.paste(vgradient((S, S), top, bottom, y0 / 32, y1 / 32), (0, 0), m)

    # the hull: one fat stroke, cut at a slant
    paint([(2.8, 17.4), (29.6, 15.6), (25.2, 23.4), (8.4, 24.2)], W_SUN, W_SUNLO, 16, 24)
    # the sail: a stroke down and one across; hollow in a call
    sail = [(15.6, 2.4), (25.8, 13.2), (13.8, 14.6)]
    if state == 'talking':
        paint(sail, W_ACID, W_ACIDLO, 3, 14)
    else:
        ImageDraw.Draw(img).polygon(P(sail), fill=W_BONE)
        if state != 'normal':
            cx, cy = sum(p[0] for p in sail) / 3, sum(p[1] for p in sail) / 3
            k = 0.42 if n >= 24 else 0.3
            ImageDraw.Draw(img).polygon(P([(cx + (x - cx) * k, cy + (y - cy) * k) for x, y in sail]), fill=W_INK)
    ImageDraw.Draw(img).polygon(P([(12.9, 3.6), (10.0, 14.8), (6.6, 15.2)]), fill=W_BONE if state != 'talking' else W_ACID)

    # muted: a red slash across; deafened: two
    def slash(a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]
        length = math.hypot(dx, dy)
        nx, ny = -dy / length, dx / length
        for w, c in ((3.6 if n >= 24 else 4.2, W_INK), (2.0 if n >= 24 else 2.4, W_BLOOD)):
            d2 = ImageDraw.Draw(img)
            d2.polygon(P([a, (a[0] + dx * 0.3 + nx * w, a[1] + dy * 0.3 + ny * w), b, (a[0] + dx * 0.6 - nx * w, a[1] + dy * 0.6 - ny * w)]), fill=c)

    if state in ('muted', 'deafened'):
        slash((3.0, 29.6), (30.0, 2.4))
    if state == 'deafened':
        slash((2.6, 2.4), (29.6, 29.6))

    # unread: a red mark in the corner
    if unread:
        for g, c in ((1.7, W_INK), (0.0, W_BLOOD)):
            ImageDraw.Draw(img).polygon(P([(3.4 - g, 1.0 - g), (12.6 + g, 1.0 - g), (10.6 + g, 11.4 + g), (1.4 - g, 11.4 + g)]), fill=c)
    return img.resize((n, n), Image.LANCZOS)


def tray_wanted(out):
    out.mkdir(parents=True, exist_ok=True)
    for name in ('normal', 'voice', 'talking', 'muted', 'deafened'):
        for suffix, unread in (('', False), ('-unread', True)):
            wanted_icon(32, name, unread).save(out / f'{name}{suffix}.png')
            ico([wanted_icon(n, name, unread) for n in TRAY_SIZES], out / f'{name}{suffix}.ico')
    wanted_icon(256, 'normal', False).save(out / 'app.png')
    ico([wanted_icon(n, 'normal', False) for n in APP_SIZES], out / 'app.ico')
    S = 16 * 8
    o = Image.new('RGBA', (S, S), CLEAR)
    for g, c in ((0.0, W_INK), (1.6, W_BLOOD)):
        k = S / 16
        ImageDraw.Draw(o).polygon([(x * k, y * k) for x, y in ((4 + g, 1 + g), (15.6 - g, 1 + g), (12 - g, 15 - g), (0.4 + g, 15 - g))], fill=c)
    ico([o.resize((n, n), Image.LANCZOS) for n in OVERLAY_SIZES], out / 'overlay-unread.ico')


def main():
    big = stamp(glass(32, 2, 6, 5), 'icon-32.txt', 2)
    small = stamp(glass(16, 1, 3, 2), 'icon-16.txt', 1)

    icons = ROOT / 'build' / 'icons'
    icons.mkdir(parents=True, exist_ok=True)
    for s in (16, 24, 32, 48, 64, 96, 128, 256, 512):
        nearest(small if s < 32 else big, s).save(icons / f'{s}x{s}.png')
    nearest(big, 512).save(ROOT / 'build' / 'icon.png')
    nearest(big, 512).save(ROOT / 'resources' / 'icon.png')
    # (the windows program: 20 to 36 px drawn for themselves, like the tray's)
    middle = {}
    for n in (20, 24, 30, 36):
        middle[n] = glass(n, *((1, 4, 3) if n < 30 else (2, 6, 5)))
        px = middle[n].load()
        for y, row in enumerate(small_boat(n)):
            for x, ch in enumerate(row):
                if ch in INK:
                    px[x, y] = INK[ch]
    ico([small, middle[20], middle[24], middle[30], big, middle[36], nearest(middle[20], 40), nearest(middle[24], 48)] + [nearest(big, s) for s in (64, 128, 256)], ROOT / 'build' / 'icon.ico')

    tray = ROOT / 'resources' / 'tray'
    for old in tray.glob('*.*'):
        old.unlink()
    for name, colours in PIXEL_SETS.items():
        tray_pixel(tray / name, colours)
    for name, colours in WATER_SETS.items():
        tray_water(tray / name, colours)
    tray_wanted(tray / 'wanted')
    print('icons written')


if __name__ == '__main__':
    main()
