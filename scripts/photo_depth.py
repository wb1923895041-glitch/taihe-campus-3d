"""Turn a 3D-camera distance render (grey = 6 m / distance) into the disparity map that drives the Flow photo of the same view."""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
d = np.asarray(Image.open('shots/depth-teaching.jpg').convert('L').resize((1360, 765), Image.BILINEAR)) / 255.
W, H, S = 1360, 765, 2                      # photo is 2720 x 1530
# the 3D sculpture differs from the real one, so take it out (ground/wall from its left and right) ...
box = np.zeros_like(d, bool); box[405:735, 540:800] = True
ys, xs = np.where(box); y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
for y in range(y0, y1 + 1): d[y, x0:x1 + 1] = np.linspace(np.median(d[y, x0 - 9:x0]), np.median(d[y, x1 + 1:x1 + 10]), x1 - x0 + 1)
# ... and put the photographed outline back at its true distance (traced on a 1.55x crop at 1050,820)
im = Image.new('L', (W * 2, H * 2)); g = ImageDraw.Draw(im); q = lambda P: [(1050 + (x - 965) / 1.55, 820 + y / 1.55) for x, y in P]
g.polygon(q([(1134,720),(1617,720),(1634,825),(1628,930),(1648,935),(1648,950),(1075,950),(1075,933),(1100,930),(1092,825)]), 255)
g.polygon(q([(1053,596),(1070,573),(1160,562),(1300,650),(1400,665),(1480,705),(1562,760),(1555,780),(1480,792),(1370,795),(1290,785),(1240,755),(1130,680)]), 255)
g.polygon(q([(1707,231),(1600,262),(1450,312),(1360,352),(1260,425),(1190,505),(1163,575),(1175,615),(1240,643),(1300,655),(1400,630),(1500,575),(1580,510),(1656,437),(1590,478),(1510,525),(1560,490),(1598,437),(1500,490),(1400,520),(1350,522),(1328,490),(1332,445),(1360,410),(1440,365),(1560,310)]), 255)
g.line(q([(1091,38),(1718,707)]), 255, 11); bx, by = q([(1179,136)])[0]; g.ellipse((bx - 41, by - 41, bx + 41, by + 41), 255)
m = nd.binary_dilation(np.asarray(im.resize((W, H), Image.BILINEAR)) > 60, iterations=2)
d = np.where(m, np.maximum(d, 6 / 22.2), d)
d = nd.maximum_filter(d, 3)                 # nearer surfaces own their edge pixels
d = np.clip(d, 0, 1)
import base64, io, json, pathlib
def uri(im, fmt, **k): f = io.BytesIO(); im.save(f, fmt, **k); return f'data:image/{fmt.lower()};base64,' + base64.b64encode(f.getvalue()).decode()
photo = Image.open('flow/成图/教学楼.jpg').convert('RGB').resize((2560, 1440), Image.LANCZOS)
pathlib.Path('site/depth').mkdir(exist_ok=True)
depth = Image.fromarray((d * 255).round().astype('uint8')); depth.save('shots/depth-final.png')
pathlib.Path('site/depth/teaching.js').write_text('(window.DEPTH = window.DEPTH || {}).teaching = ' + json.dumps({'photo': uri(photo, 'JPEG', quality=88), 'depth': uri(depth, 'PNG', optimize=True)}) + ';', encoding='utf8')
