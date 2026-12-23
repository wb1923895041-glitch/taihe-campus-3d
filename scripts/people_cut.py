"""Cuts the four views out of each character sheet: mask, box, colours grown past the outline."""
import numpy as np
from PIL import Image
from scipy import ndimage as nd
NAMES = ['boy', 'girl', 'teacher_m', 'teacher_f']; HEIGHT = dict(boy=1.73, girl=1.62, teacher_m=1.71, teacher_f=1.60)

def views(name):
    im = np.asarray(Image.open(f'flow/人物/{name}.jpg').convert('RGB')).astype(np.float32)
    h, w, _ = im.shape
    s = nd.gaussian_filter(im, (1.2, 1.2, 0))
    # the backdrop: a smooth surface through everything that is certainly not a person
    rough = np.abs(s - np.median(s[:60], axis=(0, 1))).max(2) > 26
    rough = nd.binary_dilation(rough, iterations=26); ok = ~rough
    bg = np.stack([nd.gaussian_filter(np.where(ok, s[..., c], 0), 60) / np.maximum(nd.gaussian_filter(ok.astype(np.float32), 60), 1e-4) for c in range(3)], 2)
    d = s - bg; chroma = np.abs(d - d.mean(2, keepdims=True)).max(2); dark = -d.mean(2); light = d.mean(2)
    g = np.hypot(nd.sobel(s.mean(2), 0), nd.sobel(s.mean(2), 1)) / 8
    # soft floor shadows are dark but smooth and colourless; cloth is much darker, whites are a little lighter
    m = (dark > 34) | (light > 5.5) | (chroma > 9) | (g > 5.5)
    raw = m.copy(); blank = nd.binary_opening((np.abs(d).max(2) < 6.5) & (g < 3), iterations=3)
    m = nd.binary_closing(m, iterations=5); m = nd.binary_fill_holes(m); m = nd.binary_opening(m, iterations=3)
    lab, n = nd.label(m); size = nd.sum(m, lab, range(1, n + 1)); big = [i + 1 for i in np.argsort(-size)[:4]]
    out = []
    for i in big:
        k = nd.binary_fill_holes(lab == i); ys, xs = np.nonzero(k); y0, y1 = ys.min(), ys.max(); near = nd.distance_transform_edt(k) < 60; hole, nh = nd.label(k & blank)
        for j in range(1, nh + 1):
            q = hole == j; yy = np.nonzero(q)[0].mean()
            if q.sum() > 60 and yy < y0 + 0.9 * (y1 - y0) and (near[q].mean() > 0.5): k = k & ~nd.binary_dilation(q, iterations=3)
        out.append((xs.mean(), k))
    out.sort(key=lambda t: t[0]); return im, [k for _, k in out]

if __name__ == '__main__':
    tiles = []
    for n in NAMES:
        im, ms = views(n); show = im.copy(); allm = np.zeros(im.shape[:2], bool)
        for m in ms:
            allm |= m; ys, xs = np.nonzero(m); print(n, 'y', ys.min(), ys.max(), 'x', xs.min(), xs.max())
        show[~allm] = (255, 0, 255); tiles.append(Image.fromarray(show.astype(np.uint8)).resize((1360, 765)))
    o = Image.new('RGB', (1360, 765 * 2)); o = Image.new('RGB', (2720, 1530))
    for i, t in enumerate(tiles): o.paste(t, (i % 2 * 1360, i // 2 * 765))
    o.save('shots/z-cut.jpg', quality=92)
