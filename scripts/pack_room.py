"""Packs blender/export/room.bin (written by __bakeRoom() on the dev page) into public/room.js; src/core/roomlight.ts undoes it."""
import base64, gzip, pathlib
import numpy as np
from scipy.ndimage import gaussian_filter
root = pathlib.Path(__file__).resolve().parent.parent
nx, ny, nz = 208, 14, 46
d = np.fromfile(root / 'blender/export/room.bin', np.uint8).reshape(-1, nz * ny * nx, 3)
out = []
for k in range(len(d)):
    for c in range(3):
        a = gaussian_filter(d[k, :, c].reshape(nz, ny, nx).astype(float), 1.0 if k in (2, 3) else 0.5)
        a = np.round(a / 2) * 2 if k % 2 == 0 else np.round(a / 4) * 4
        out.append(np.diff(a.clip(0, 255).astype(np.uint8), axis=2, prepend=0).astype(np.uint8).tobytes())
b = gzip.compress(b''.join(out), 9)
(root / 'public/room.js').write_text('window.__ROOM="' + base64.b64encode(b).decode() + '";', encoding='utf8')
print(round((root / 'public/room.js').stat().st_size / 1e6, 1), 'MB')
