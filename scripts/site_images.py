"""Fill site/images from flow/成图 (finished pictures, named by place) or, where none exists yet, the 3D shot."""
import json, pathlib, shutil
from PIL import Image
root = pathlib.Path(__file__).resolve().parent.parent
done, out = root / 'flow/成图', root / 'site/images'
names = {'hero': '首页', 'westgate': '西大门', 'lake': '状元湖', 'park': '喷泉', 'zonghe': '综合楼', 'dome': '科技楼', 'teaching': '教学楼',
         'plaza': '集会广场', 'newblock': '新教学楼', 'oldhall': '花戏楼', 'eastgate': '东大门', 'track': '新运动场'}
kinds = {}
for id_, name in names.items():
    hit = next((p for e in ('png', 'jpg', 'jpeg', 'webp') for p in [done / f'{name}.{e}'] if p.exists()), None)
    src = hit or root / f"shots/site-{'lake' if id_ == 'hero' else id_}.jpg"
    if not hit and id_ != 'hero': shutil.copy(src, root / f'flow/3D参考图/{name}.jpg')
    im = Image.open(src).convert('RGB')
    if im.width > 2400: im = im.resize((2400, round(im.height * 2400 / im.width)), Image.LANCZOS)
    im.save(out / f'{id_}.jpg', quality=86, progressive=True, optimize=True)
    kinds[id_] = 'ai' if hit else '3d'
Image.open(root / 'shots/site-overview.jpg').save(out / 'campus3d.jpg', quality=86)
(root / 'site/images.js').write_text('window.PICTURES = ' + json.dumps(kinds) + ';\n', encoding='utf8')
print(kinds)
