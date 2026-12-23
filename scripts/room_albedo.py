"""Turns the Google Flow pictures of the rooms into surface colours for the 3D rooms (src/core/roomphotos.ts).
1 recognises each picture in Downloads by its outline (or takes flow/成图室内/<id>.jpg)  2 nudges it onto the model's outlines
3 divides out the light in the picture, estimated between neighbouring points of like orientation  4 packs public/roompics.js
Needs the buffers written by `__taihe.interior.photos.dump(...)` on the dev page."""
import base64, io, json, pathlib, sys, time
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, sobel, map_coordinates, zoom, median_filter
root = pathlib.Path(__file__).resolve().parent.parent
ex, out = root / 'blender/export', root / 'flow/成图室内'; out.mkdir(exist_ok=True)
meta = json.loads((ex / 'roomview.json').read_text()); w, h, names = meta['w'], meta['h'], meta['names']
IDS = [c['id'] for c in meta['cams']]
ref = {p.stem.split('-')[1]: p for p in (root / 'flow/参考室内').glob('room*-*.jpg')}

def outline(im):
    g = np.asarray(im.convert('L').resize((320, 180), Image.LANCZOS), float); e = gaussian_filter(np.hypot(sobel(g, 0), sobel(g, 1)), 1.2)
    e = np.minimum(e, np.percentile(e, 95)); return (e - e.mean()) / e.std()
if '--import' in sys.argv:
    R = {k: outline(Image.open(p)) for k, p in ref.items()}; best = {}
    for f in (pathlib.Path.home() / 'Downloads').glob('*.jp*g'):
        if f.stat().st_mtime < time.time() - 7200: continue
        o = outline(Image.open(f)); s = sorted(((float((o * r).mean()), k) for k, r in R.items()), reverse=True)
        print(f.name, Image.open(f).size, s[0], s[1])
        if s[0][0] > .3 and s[0][0] > best.get(s[0][1], (0,))[0]: best[s[0][1]] = (s[0][0], f)
    for k, (s, f) in best.items(): Image.open(f).convert('RGB').save(out / f'{k}.jpg', quality=96)
    print('还缺', [k for k in IDS if not (out / f'{k}.jpg').exists()])
    sys.exit()

lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 1e-9, None) ** (1 / 2.4) - .055)
load = lambda k, i: np.fromfile(ex / f'roomview_{k}_{i}.bin', np.float32).reshape(h, w, 4)[::-1]
PLAIN = np.array([n.startswith(('lamp', 'screen', 'window_glass', 'beaker', 'brown_glass', 'liquid', 'water', 'bottle')) for n in names])
S = 8
MEND = {'cdoor': [(232, 306, 58, 140)]}
MUL = {'floor_tile': .78, 'corridor_tile': .56} # a floor alone in its direction hides its own darkness in the light estimate
def edges(g): return gaussian_filter(np.hypot(sobel(g, 0), sobel(g, 1)), 1.0)

V = {}
for c in meta['cams']:
    k = c['id']; f = out / f'{k}.jpg'
    if not f.exists(): print('没有', k); continue
    a, b = load(k, 1), load(k, 2); alb, num, n, d = a[..., :3], a[..., 3].round().astype(int), b[..., :3], b[..., 3]
    ph = np.asarray(Image.open(f).resize((w, h), Image.LANCZOS), np.float32) / 255
    # 2 nudge: best shift of 12 x 7 patches, smoothed
    r = np.asarray(Image.open(ref[k]).convert('L').resize((w, h)), np.float32); e0, e1 = edges(r), edges(ph.mean(2) * 255)
    e0, e1 = np.minimum(e0, np.percentile(e0, 97)), np.minimum(e1, np.percentile(e1, 97)); gx, gy = 14, 8; sh, cf = np.zeros((gy, gx, 2)), np.zeros((gy, gx)); M = 14
    for y in range(gy):
        for x in range(gx):
            y0, x0 = int((y + .5) * h / gy), int((x + .5) * w / gx); hw, hh = 110, 100
            ys, xs = slice(max(M, y0 - hh), min(h - M, y0 + hh)), slice(max(M, x0 - hw), min(w - M, x0 + hw)); A = e0[ys, xs][::2, ::2]; A = A - A.mean(); bst = []
            for dy in range(-M, M + 1, 2):
                for dx in range(-M, M + 1, 2):
                    B = e1[ys.start + dy:ys.stop + dy:2, xs.start + dx:xs.stop + dx:2]; B = B - B.mean(); bst.append(((A * B).mean() / (A.std() * B.std() + 1e-6), dy, dx))
            m = max(bst); z = [q[0] for q in bst if q[1] == 0 and q[2] == 0][0]; sh[y, x] = (m[1], m[2]) if m[0] > z + .02 else (0, 0); cf[y, x] = max(m[0], .02) ** 2
    s2 = np.stack([gaussian_filter(sh[..., i] * cf, .8) / gaussian_filter(cf, .8) for i in (0, 1)], -1)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); gc = [(yy / h * gy - .5), (xx / w * gx - .5)]
    sy, sx = (map_coordinates(s2[..., i], gc, order=1, mode='nearest') for i in (0, 1))
    print(k, '平均错位 %.1f px, 最大 %.1f px, 吻合 %.2f' % (np.hypot(sy, sx).mean(), np.hypot(sy, sx).max(), np.sqrt(cf.mean())))
    big = np.asarray(Image.open(f).resize((2048, 1152), Image.LANCZOS), np.float32) / 255; K = 2048 / w
    Y, X = np.mgrid[0:1152, 0:2048].astype(np.float32); q = [Y / K, X / K]
    big = np.stack([map_coordinates(big[..., i], [Y + K * map_coordinates(sy, q, order=1, mode='nearest'), X + K * map_coordinates(sx, q, order=1, mode='nearest')], order=1, mode='nearest') for i in range(3)], -1)
    for y0, y1, x0, x1 in MEND.get(k, []): # a wall mark the picture invented: carry the paint across
        t = np.linspace(0, 1, x1 - x0)[None, :, None]; big[y0:y1, x0:x1] = big[y0:y1, x0 - 12:x0 - 2].mean(1, keepdims=True) * (1 - t) + big[y0:y1, x1 + 2:x1 + 12].mean(1, keepdims=True) * t
    P = lin(big); small = np.asarray(Image.fromarray((big * 255).clip(0, 255).astype(np.uint8)).resize((w, h), Image.LANCZOS), np.float32) / 255
    # world position
    inv, W = (np.array(c[i]).reshape(4, 4).T for i in ('inv', 'world')); nx, ny = (xx + .5) / w * 2 - 1, 1 - (yy + .5) / h * 2
    ray = np.stack([nx * inv[0, 0], ny * inv[1, 1], -np.ones_like(nx)], -1); pos = (ray * d[..., None]) @ W[:3, :3].T + W[:3, 3]
    V[k] = dict(P=P, p=lin(small), alb=alb, num=num, n=n, d=d, pos=pos, ok=(d > 0) & ~PLAIN[num])

group = lambda k: 'corr' if k.startswith('corr') else 'c' if k.startswith('c8') else 'lab' if k.startswith('lab') else 'office'
tint = np.ones((len(names), 3)); lum = np.array([.2126, .7152, .0722])

def light(v):
    """light in the picture: picture / tinted model colour, averaged over nearby points that face the same way"""
    m = np.clip(v['alb'] * tint[v['num']], .03, 1); rt = np.clip(v['p'], .002, 1) / m; g = lambda a: a[S // 2::S, S // 2::S]
    # block medians keep outliers (print on covers, chalk) out
    l = np.log(rt); B = np.stack([l[i::S, j::S][:h // S, :w // S] for i in (1, 3, 5, 7) for j in (1, 3, 5, 7)]); ok = np.stack([v['ok'][i::S, j::S][:h // S, :w // S] for i in (1, 3, 5, 7) for j in (1, 3, 5, 7)])
    L = np.nanmedian(np.where(ok[..., None], B, np.nan), 0); w0 = np.isfinite(L[..., 0]) * 1.; L = np.nan_to_num(L); X, N = g(v['pos']), g(v['n']); hh, ww = w0.shape; X, N = X[:hh, :ww], N[:hh, :ww]
    A, Z, R = np.zeros_like(L), np.full(w0.shape, 1e-9), 14
    for dy in range(-R, R + 1):
        for dx in range(-R, R + 1):
            a = slice(max(0, dy), hh + min(0, dy)), slice(max(0, dx), ww + min(0, dx)); b = slice(max(0, -dy), hh + min(0, -dy)), slice(max(0, -dx), ww + min(0, -dx))
            q = w0[a] * np.exp(-((X[a] - X[b]) ** 2).sum(-1) / (2 * .7 ** 2)) * np.clip((N[a] * N[b]).sum(-1), 0, 1) ** 6 * np.exp(-(dx * dx + dy * dy) / 128); A[b] += L[a] * q[..., None]; Z[b] += q
    return A / Z[..., None], X, N, Z
for it in range(4):
    num, den = np.zeros_like(tint), np.zeros(len(names))
    for v in V.values():
        L, X, N, Z = light(v); v['L'] = (L, X, N, Z); g = lambda a: a[S // 2::S, S // 2::S][:L.shape[0], :L.shape[1]]
        ok = g(v['ok']) & (Z > .5); r = np.log(np.clip(g(v['p']), .002, 1)) - L - np.log(np.clip(g(v['alb']) * tint[g(v['num'])], .03, 1)); r = np.clip(r, -1.2, 1.2)
        np.add.at(num, g(v['num'])[ok], r[ok]); np.add.at(den, g(v['num'])[ok], 1)
    tint *= np.exp(num / (den + 12)[:, None] * .8)
    # overall brightness stays the model's
    tot = np.exp((np.log(tint) * den[:, None]).sum(0) / den.sum()); tint /= tot
tint = tint.clip(.35, 2.2)
pics = {}
(root / 'shots').mkdir(exist_ok=True)
for k, v in V.items():
    L, X, N, Z = light(v); H, Wd = 1152, 2048; ky, kx = h / H, w / Wd
    # bring the light to full size, again only between points of like orientation
    yy, xx = np.mgrid[0:H, 0:Wd]; iy, ix = ((yy + .5) * ky).astype(int), ((xx + .5) * kx).astype(int); n, p = v['n'][iy, ix], v['pos'][iy, ix]; A, T = np.zeros((H, Wd, 3)), np.full((H, Wd), 1e-6)
    fy, fx = (iy - S / 2) / S, (ix - S / 2) / S; y0, x0 = np.floor(fy).astype(int), np.floor(fx).astype(int)
    for dy in (-1, 0, 1, 2):
        for dx in (-1, 0, 1, 2):
            a, b = (y0 + dy).clip(0, L.shape[0] - 1), (x0 + dx).clip(0, L.shape[1] - 1); q = np.exp(-((fy - y0 - dy) ** 2 + (fx - x0 - dx) ** 2) / 1.6) * (np.clip((n * N[a, b]).sum(-1), 0, 1) ** 6 * np.exp(-((p - X[a, b]) ** 2).sum(-1) / .18) + 1e-5) * (Z[a, b] > .05)
            A += L[a, b] * q[..., None]; T += q
    LL = A / T[..., None]; ce = np.median(LL[v['ok'][iy, ix]], 0); E = np.exp(ce + .82 * (LL - ce)); al = v['P'] / E * .84 # small shadows between things stay
    plain = ~v['ok'][iy, ix]; al = np.where(plain[..., None], v['P'], al)
    # highlights and deep gaps between things are light too, but softly
    m = np.clip(v['alb'][iy, ix] * tint[v['num'][iy, ix]], .03, 1); g0, g1 = al @ lum, m @ lum; k1 = np.clip(g1 * 3.2 + .08, 0, .92); gain = np.where(g0 > k1, k1 / g0 * (g0 / k1) ** .3, 1); al = al * np.where(plain, 1, gain)[..., None] * np.array([MUL.get(n, 1) for n in names])[v['num'][iy, ix]][..., None]; g0 = (al @ lum)[..., None]; al = np.clip(g0 + (al - g0) * 1.14, 0, .95)
    im = Image.fromarray((srgb(al) * 255 + .5).clip(0, 255).astype(np.uint8)); b = io.BytesIO(); im.save(b, 'JPEG', quality=90, subsampling=0); v['al'] = al.astype(np.float32); pics[k] = 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode(); im.resize((960, 540)).save(root / f'shots/z-al-{k}.jpg')
# the bare model colour next to a picture must agree with it: the middle ratio over everything the pictures show
rat = [[] for _ in names]
for v in V.values():
    iy, ix = np.mgrid[1:h:4, 1:w:4]; q = np.log(np.clip(v['al'][(iy * 1152 / h).astype(int), (ix * 2048 / w).astype(int)], .008, 1) / np.clip(v['alb'][iy, ix], .008, 1)); nn = np.where(v['ok'][iy, ix], v['num'][iy, ix], -1)
    for i in np.unique(nn[nn >= 0]): rat[i].append(q[nn == i])
for i, a in enumerate(rat):
    a = np.concatenate(a) if a else np.zeros((0, 3))
    if len(a) > 60: tint[i] = np.exp(np.median(a, 0)).clip(.2, 3)
# real floor, paint and wood for the places no picture sees: the clearest flat piece of each, squared up and made to repeat
TILES = [('floor_tile', 1, 1.2, None), ('corridor_tile', 1, 1.2, None), ('wall', 0, 1.0, (1.5, 2.9)), ('wall', 0, .9, (.16, 1.17)), ('desk_top', 1, .3, None), ('door', 0, .34, None)]
Q, tiles = 512, []
for name, up, size, yr in TILES:
    best = (1e-3, None)
    for k, v in V.items():
        sel = (v['num'] == names.index(name)) & (np.abs(v['n'][..., 1]) > .9 if up else np.abs(v['n'][..., 1]) < .1) & ((v['pos'][..., 1] > yr[0]) & (v['pos'][..., 1] < yr[1]) if yr else True)
        c = next(c for c in meta['cams'] if c['id'] == k); W = np.array(c['world']).reshape(4, 4).T; inv = np.array(c['inv']).reshape(4, 4).T; VP = np.linalg.inv(inv) @ np.linalg.inv(W)
        ys, xs = np.nonzero(sel); rng = np.random.default_rng(1)
        if len(ys) < 1500: continue
        i = names.index(name); mid = np.clip(np.median(v['alb'][sel], 0) * tint[i], .03, 1)
        for j in rng.choice(len(ys), 1500):
            o, n = v['pos'][ys[j], xs[j]].copy(), v['n'][ys[j], xs[j]]
            if up and 'tile' in name: o[[0, 2]] = np.round(o[[0, 2]] / .6) * .6
            U, D = (np.array([1., 0, 0]), np.array([0, 0, 1.])) if up else (np.array([n[2], 0, -n[0]]), np.array([0, -1., 0]))
            def grab(q):
                a = (np.arange(q) + .5) / q * size; pt = o + a[None, :, None] * U + a[:, None, None] * D; h4 = np.concatenate([pt, np.ones(pt.shape[:2] + (1,))], -1) @ VP.T; z = h4[..., 3]; return (h4[..., 0] / z * .5 + .5) * w, (.5 - h4[..., 1] / z * .5) * h, z
            x, y, z = grab(24)
            if z.min() < .2 or x.min() < 2 or y.min() < 2 or x.max() > w - 3 or y.max() > h - 3: continue
            iy, ix = y.astype(int), x.astype(int); good = ((np.abs(v['d'][iy, ix] - z) < .02) & (v['num'][iy, ix] == names.index(name))).mean()
            ax, ay = np.hypot(np.diff(x, axis=1), np.diff(y, axis=1)).min(), np.hypot(np.diff(x, axis=0), np.diff(y, axis=0)).min(); sc = min(ax, ay) * max(0, good - .9) * 10
            if sc > best[0] * .15: # nothing else may lie on it: every spot close to the middle colour
                px = v['al'][(y * 1152 / h).astype(int), (x * 2048 / w).astype(int)]; md = np.median(px, (0, 1)); far = np.abs(np.log(np.clip(px, .01, 1) / md)).max(-1); sc *= np.exp(-9 * max(0, np.percentile(far, 97) - .22) - 5 * max(0, np.abs(np.log(md / mid)).max() - .4)) * (good > .995)
            if sc > best[0]: best = (sc, k, o, U, D, good)
    if best[1] is None: print('没有干净的', name); tiles.append(None); continue
    _, k, o, U, D, good = best; v = V[k]; c = next(c for c in meta['cams'] if c['id'] == k); VP = np.linalg.inv(np.array(c['inv']).reshape(4, 4).T) @ np.linalg.inv(np.array(c['world']).reshape(4, 4).T)
    def cut(m):
        a = ((np.arange(m) + .5) / Q) * size; pt = o + a[None, :, None] * U + a[:, None, None] * D; h4 = np.concatenate([pt, np.ones(pt.shape[:2] + (1,))], -1) @ VP.T; z = h4[..., 3]; return np.stack([map_coordinates(v['al'][..., i], [(.5 - h4[..., 1] / z * .5) * 1152 - .5, (h4[..., 0] / z * .5 + .5) * 2048 - .5], order=1, mode='nearest') for i in range(3)], -1)
    t = cut(Q); mean = np.exp(np.log(np.clip(t, .01, 1)).mean((0, 1)))
    slow = np.stack([gaussian_filter(t[..., i], Q / 5, mode='nearest') for i in range(3)], -1); t = t / slow * mean
    r = np.clip(np.minimum(np.arange(Q), Q - 1 - np.arange(Q)) / 40, 0, 1) # edges melt into the opposite edge
    if 'tile' not in name:
        r = r * r * (3 - 2 * r)
        for ax in (0, 1): f = np.flip(t, ax); g = r[:, None, None] if ax == 0 else r[None, :, None]; t = t * (.5 + .5 * g) + f * (.5 - .5 * g)
    b = io.BytesIO(); im = Image.fromarray((srgb(t.clip(0, 1)) * 255).astype(np.uint8)); im.save(b, 'JPEG', quality=92); im.save(root / f'shots/z-tile{len(tiles)}.jpg'); tiles.append('data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()); print(name, k, o.round(2), round(good, 2), mean.round(2))
pics['tiles'] = tiles
(root / 'public/roompics.js').write_text('window.__ROOMPICS=' + json.dumps({'tiles': pics.pop('tiles'), 'pics': pics, 'tints': {n: [round(float(x), 3) for x in t] for n, t in zip(names, tint)}}) + ';', encoding='utf8')
print({n: [round(float(x), 2) for x in t] for n, t in zip(names, tint) if abs(np.log(t)).max() > .25}); print(list(pics), round((root / 'public/roompics.js').stat().st_size / 1e6, 1), 'MB')
