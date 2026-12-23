"""Packs the finished Flow pictures into public/photos.js (data URIs, so WebGL may read them from file://)."""
import base64, io, json, pathlib
from PIL import Image
root = pathlib.Path(__file__).resolve().parent.parent
NAMES = {'westgate': '西大门', 'lake': '状元湖', 'park': '喷泉', 'zonghe': '综合楼', 'dome': '科技楼', 'teaching': '教学楼', 'plaza': '集会广场',
         'newblock': '新教学楼', 'oldhall': '花戏楼', 'eastgate': '东大门', 'track': '新运动场',
         'aerial_sw': '航拍西南', 'aerial_ne': '航拍东北', 'aerial_se': '航拍东南', 'aerial_nw': '航拍西北'}
out = {}
for k, n in NAMES.items():
    f = root / f'flow/成图/{n}.jpg'
    if not f.exists(): continue
    b = io.BytesIO(); Image.open(f).convert('RGB').resize((2560, 1440), Image.LANCZOS).save(b, 'JPEG', quality=88)
    out[k] = 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()
(root / 'public/photos.js').write_text('window.__PHOTOS=' + json.dumps(out) + ';', encoding='utf8')
print(list(out), round((root / 'public/photos.js').stat().st_size / 1e6, 1), 'MB')
