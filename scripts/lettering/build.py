"""Brush lettering that looks the same on every computer: the school's name as outlines (for solid letters) and a small font with
the characters used on signs. Ma Shan Zheng, SIL Open Font License 1.1, from github.com/google/fonts.
python3 scripts/lettering/build.py MaShanZheng-Regular.ttf   (needs fonttools, brotli)"""
import sys, io, re, glob, base64, json
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.pens.svgPathPen import SVGPathPen
src = sys.argv[1]; f = TTFont(src); cm = f.getBestCmap(); gs = f.getGlyphSet(); em = f['head'].unitsPerEm; name = {}
for ch in '安徽省太和中学':
    p = SVGPathPen(gs, ntos=lambda v: str(round(v))); gs[cm[ord(ch)]].draw(p); name[ch] = p.getCommands()
chars = sorted({c for p in glob.glob('src/world/*.ts') for c in open(p, encoding='utf8').read() if '\u4e00' <= c <= '\u9fff' and ord(c) in cm})
o = subset.Options(); o.flavor = 'woff2'; o.layout_features = []; o.name_IDs = [0, 1, 2, 13, 14]; s = subset.Subsetter(o); s.populate(unicodes=[ord(c) for c in chars] + [32]); s.subset(f); f.flavor = 'woff2'
b = io.BytesIO(); f.save(b)
open('src/core/brush.ts', 'w', encoding='utf8').write('// made by scripts/lettering/build.py from Ma Shan Zheng (SIL Open Font License 1.1, Copyright 2018 The Ma Shan Zheng Project Authors)\nexport const EM = %d;\nexport const NAME: Record<string, string> = %s;\nexport const BRUSH = \'data:font/woff2;base64,%s\';\n' % (em, json.dumps(name, ensure_ascii=False), base64.b64encode(b.getvalue()).decode()))
print(len(chars), 'characters', len(b.getvalue()) // 1000, 'kB')
