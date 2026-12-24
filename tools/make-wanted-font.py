#!/usr/bin/env python3
"""The Wanted theme's lettering, as ttf files for src/renderer/fonts:

  FatcapBlack.ttf  blackletter for titles: Pirata One, 13 % wider and a little heavier
  FatcapWide.ttf   for buttons and labels: Anybody at width 128, weight 760
  Barlow.ttf, BarlowBold.ttf  for everything that is read

All with German and Polish letters. Needs fonttools, brotli and skia-pathops, and the npm
packages @fontsource/pirata-one, @fontsource/barlow and @fontsource-variable/anybody
(woff2 files) in one folder:

  python3 tools/make-wanted-font.py <folder with node_modules>
"""
import sys
from pathlib import Path

import pathops
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.fontBuilder import FontBuilder
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'src/renderer/fonts'
KEEP = (
    ''.join(chr(c) for c in range(0x20, 0x7F))
    + '\u00a0ÄÖÜäöüßẞĄĆĘŁŃÓŚŹŻąćęłńóśźż'
    + 'ÀÁÂÃÅÆÇÈÉÊËÌÍÎÏÑÒÔÕØÙÚÛÝàáâãåæçèéêëìíîïñòôõøùúûýÿŒœŠšŽžČčĎďĚěŇňŘřŤťŮů'
    + '–—…„“”‚‘’«»‹›·•×°€£§©®™¡¿±½¼¾²³'
)


def glyph_of(fonts, ch, fn=None):
    """the outline of a character from the first font that has it (as a pathops path), and its width"""
    for f in fonts:
        name = f.getBestCmap().get(ord(ch))
        if name:
            gs = f.getGlyphSet()
            path = pathops.Path()
            rec = DecomposingRecordingPen(gs)
            gs[name].draw(rec)
            rec.replay(path.getPen())
            return path, gs[name].width
    return None, None


def build(fonts, out, family, names, scale=1.0, heavy=0.0, chars=KEEP):
    upm = fonts[0]['head'].unitsPerEm
    glyphs, widths, cmap, order = {}, {}, {}, ['.notdef']
    pen = TTGlyphPen(None)
    glyphs['.notdef'], widths['.notdef'] = pen.glyph(), (upm // 2, 0)
    missing = []
    for ch in dict.fromkeys(chars):
        src = 'ß' if ch == 'ẞ' and glyph_of(fonts, ch)[0] is None else ch
        path, width = glyph_of(fonts, src)
        if path is None:
            missing.append(ch)
            continue
        wide = pathops.Path()
        path.draw(TransformPen(wide.getPen(), (scale, 0, 0, 1, 0, 0)))
        if heavy:
            edge = pathops.Path(wide)
            edge.stroke(heavy * 2, pathops.LineCap.BUTT_CAP, pathops.LineJoin.MITER_JOIN, 3)
            both = pathops.Path()
            pathops.union([edge], both.getPen())
            wide.simplify()
            whole = pathops.Path()
            pathops.union([both, wide], whole.getPen())
            wide = whole
        else:
            wide.simplify()
        wide.convertConicsToQuads()
        name = f'uni{ord(ch):04X}'
        tt = TTGlyphPen(None)
        wide.draw(Cu2QuPen(tt, upm / 1000, reverse_direction=False))
        g = tt.glyph()
        glyphs[name] = g
        order.append(name)
        cmap[ord(ch)] = name
        widths[name] = (round(width * scale + heavy * 2), 0)
    fb = FontBuilder(upm, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    glyf = fb.font['glyf']
    fb.setupHorizontalMetrics({n: (widths[n][0], getattr(glyf[n], 'xMin', 0) or 0) for n in order})
    h = fonts[0]['hhea']
    fb.setupHorizontalHeader(ascent=h.ascent, descent=h.descent)
    fb.setupNameTable({'familyName': family, 'styleName': 'Regular', **names})
    fb.setupOS2(sTypoAscender=h.ascent, sTypoDescender=h.descent, usWinAscent=h.ascent, usWinDescent=-h.descent, sxHeight=getattr(fonts[0]['OS/2'], 'sxHeight', 0), sCapHeight=getattr(fonts[0]['OS/2'], 'sCapHeight', 0))
    fb.setupPost(keepGlyphNames=False)
    fb.save(out)
    print(out.name, len(order), 'glyphs', out.stat().st_size, 'bytes', 'missing: ' + ''.join(missing) if missing else '')


def main():
    nm = Path(sys.argv[1]) / 'node_modules'
    if not nm.exists():
        nm = Path(sys.argv[1])
    fs = lambda *p: TTFont(nm.joinpath(*p))
    pirata = [fs('@fontsource/pirata-one/files', f'pirata-one-{s}-400-normal.woff2') for s in ('latin', 'latin-ext')]
    build(pirata, OUT / 'FatcapBlack.ttf', 'Fatcap Black', {
        'copyright': 'Copyright (c) 2012, Rodrigo Fuenzalida and Nicolas Massi',
        'licenseDescription': 'SIL Open Font License 1.1. A modified version of Pirata One, widened and made heavier.',
        'licenseInfoURL': 'https://openfontlicense.org',
    }, scale=1.13, heavy=7)
    anybody = [instantiateVariableFont(fs('@fontsource-variable/anybody/files', f'anybody-{s}-standard-normal.woff2'), {'wdth': 128, 'wght': 760}) for s in ('latin', 'latin-ext')]
    build(anybody, OUT / 'FatcapWide.ttf', 'Fatcap Wide', {
        'copyright': 'Copyright 2020 The Anybody Project Authors (https://github.com/Etcetera-Type-Co/Anybody)',
        'licenseDescription': 'SIL Open Font License 1.1. Anybody at width 128 and weight 760.',
        'licenseInfoURL': 'https://openfontlicense.org',
    })
    for weight, name, family in ((500, 'Barlow', 'Barlow'), (700, 'BarlowBold', 'Barlow Bold')):
        barlow = [fs('@fontsource/barlow/files', f'barlow-{s}-{weight}-normal.woff2') for s in ('latin', 'latin-ext')]
        build(barlow, OUT / f'{name}.ttf', family, {
            'copyright': 'Copyright 2017 The Barlow Project Authors (https://github.com/jpt/barlow)',
            'licenseDescription': 'SIL Open Font License 1.1',
            'licenseInfoURL': 'https://openfontlicense.org',
        })


main()
