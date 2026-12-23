"""Packs the traced light (blender/export/light.bin, written by __bake() on the dev page) into public/light.js:
channel by channel, 7 bits, as differences along x, which gzip shrinks well. src/core/bounce.ts undoes it."""
import base64, gzip, pathlib
import numpy as np
from scipy.ndimage import gaussian_filter
root = pathlib.Path(__file__).resolve().parent.parent
nx, ny, nz = 188, 16, 104
d = np.fromfile(root / 'blender/export/light.bin', np.uint8).reshape(-1, nz * ny * nx, 4)
out = []
for k in range(len(d)):
    for c in range(4 if k == 0 else 3):  # the fourth channel only means something in the sky block
        a = gaussian_filter(d[k, :, c].reshape(nz, ny, nx).astype(float), 0.5)  # takes the last ray noise out
        out.append(np.diff(np.round(a / 2).astype(np.uint8), axis=2, prepend=0).astype(np.uint8).tobytes())
b = gzip.compress(b''.join(out), 9)
(root / 'public/light.js').write_text('window.__LIGHT="' + base64.b64encode(b).decode() + '";', encoding='utf8')
print(round((root / 'public/light.js').stat().st_size / 1e6, 1), 'MB')
