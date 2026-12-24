"""Cut the characters used in headings and place names out of Noto Serif SC Bold, as fonts/title.woff2.
   npm pack @fontsource/noto-serif-sc && tar xzf fontsource-noto-serif-sc-*.tgz && python site/fonts/subset.py package   (needs fonttools, brotli)"""
import pathlib, re, sys, tempfile
from fontTools import merge, subset
from fontTools.ttLib import TTFont
site, src = pathlib.Path(__file__).resolve().parent.parent, pathlib.Path(sys.argv[1])
html, js = (site / 'index.html').read_text('utf8'), (site / 'app.js').read_text('utf8')
text = ''.join(re.findall(r'<(?:h[1-3]|dt)\b.*?</(?:h[1-3]|dt)>', html, re.S)) + ''.join(re.findall(r'class="motto".*?</p>', html)) + ''.join(re.findall(r"name: '([^']+)'", js))
want = {ord(c) for c in re.sub(r'<[^>]+>', '', text) if not c.isspace()} | set(range(0x20, 0x7f))
tmp, parts = pathlib.Path(tempfile.mkdtemp()), []
for f in sorted((src / 'files').glob('noto-serif-sc-*-700-normal.woff2')):
    font = TTFont(f); here = want & set(font.getBestCmap())
    if not here: continue
    want -= here; o = subset.Options(); o.layout_features = []; o.hinting = False
    s = subset.Subsetter(o); s.populate(unicodes=here); s.subset(font); font.flavor = None; parts.append(tmp / f'{len(parts)}.ttf'); font.save(parts[-1])
out = merge.Merger().merge([str(p) for p in parts]); out.flavor = 'woff2'; out.save(site / 'fonts/title.woff2')
print(len(out.getBestCmap()), 'characters; missing:', ''.join(map(chr, want)) or 'none')
