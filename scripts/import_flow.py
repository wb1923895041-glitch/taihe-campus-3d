"""Finds Google Flow pictures in the Downloads folder, recognises which place each one shows by comparing
its outlines with the 3D reference it was made from, and copies it to flow/成图/<地点>.jpg.
Usage: python scripts/import_flow.py [--dry]      Originals are never changed or removed."""
import pathlib, sys, time
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, sobel

root = pathlib.Path(__file__).resolve().parent.parent
NAMES = {'westgate': '西大门', 'lake': '状元湖', 'park': '喷泉', 'zonghe': '综合楼', 'dome': '科技楼', 'plaza': '集会广场',
         'newblock': '新教学楼', 'oldhall': '花戏楼', 'eastgate': '东大门', 'track': '新运动场', 'teaching': '教学楼',
         'aerial_sw': '航拍西南', 'aerial_se': '航拍东南', 'aerial_ne': '航拍东北', 'aerial_nw': '航拍西北'}


def outline(path):
    g = np.asarray(Image.open(path).convert('L').resize((320, 180), Image.LANCZOS), float)
    e = gaussian_filter(np.hypot(sobel(g, 0), sobel(g, 1)), 1.5)
    e = np.minimum(e, np.percentile(e, 95))
    return (e - e.mean()) / e.std()


refs = {k: outline(root / 'flow/参考' / f'{k}-3d.jpg' if k != 'teaching' else root / 'shots/site-teaching.jpg') for k in NAMES}
since = time.time() - 3 * 86400
best = {}
for f in sorted((pathlib.Path.home() / 'Downloads').iterdir()):
    if f.suffix.lower() not in ('.jpg', '.jpeg', '.png', '.webp') or f.stat().st_mtime < since:
        continue
    with Image.open(f) as im:
        w, h = im.size
    if abs(w / h - 16 / 9) > .03:
        continue
    o = outline(f)
    rank = sorted(((float((o * r).mean()), k) for k, r in refs.items()), reverse=True)
    (s, k), second = rank[0], rank[1][0]
    ok = s > .3 and s - second > .12
    print(f'{f.name}: {NAMES[k] if ok else "认不出"}  {s:.2f} / 次高 {second:.2f}  {w}x{h}')
    if ok and s > best.get(k, (0,))[0]:
        best[k] = (s, f)

for k, (s, f) in best.items():
    out = root / 'flow/成图' / f'{NAMES[k]}.jpg'
    if out.exists() and '--force' not in sys.argv:
        continue  # already chosen by hand
    if '--dry' not in sys.argv:
        Image.open(f).convert('RGB').save(out, quality=95)
    print('->', out.name, f.name)
print('还缺:', [n for n in NAMES.values() if not (root / 'flow/成图' / f'{n}.jpg').exists()])
