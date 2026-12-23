"""Pictures for the Rocketbox people: the red track suit becomes a navy and white one (an invented uniform, not checked against
the school's), clothes and head go side by side into one picture. Writes public/people.js"""
import json, base64, io, glob, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
A = 'assets_src/rocketbox/av/'; O = 'assets_src/rocketbox/out/'; S = 1024
tga = lambda n, k: (lambda f: Image.open(f[0]) if f else None)(glob.glob(f'{A}{n}__*_{k}.tga'))
def raster(name):
    """height, side, hand and bone for every texel of the clothes"""
    v = np.array(json.load(open(f'{O}{name}.json'))).reshape(-1, 3, 7); out = np.zeros((S, S, 5), np.float32); out[..., 0] = -1
    for t in v:
        uv = np.stack([(t[:, 3] % 1.0001) * S, (1 - t[:, 4] % 1.0001) * S], 1); lo = np.maximum(np.floor(uv.min(0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(uv.max(0)).astype(int) + 2, S)
        if (hi - lo).max() > S * .6 or (hi <= lo).any(): continue
        X, Y = np.meshgrid(np.arange(lo[0], hi[0]) + .5, np.arange(lo[1], hi[1]) + .5); a, b, c = uv; d = (b[0]-a[0])*(c[1]-a[1]) - (c[0]-a[0])*(b[1]-a[1])
        if abs(d) < 1e-6: continue
        w1 = ((X-a[0])*(c[1]-a[1]) - (c[0]-a[0])*(Y-a[1])) / d; w2 = ((b[0]-a[0])*(Y-a[1]) - (X-a[0])*(b[1]-a[1])) / d; w0 = 1 - w1 - w2; m = (w0 > -.15) & (w1 > -.15) & (w2 > -.15)
        for k, q in enumerate([1, 0, 2, 5]): out[lo[1]:hi[1], lo[0]:hi[0], k][m] = (w0*t[0, q] + w1*t[1, q] + w2*t[2, q])[m]
        out[lo[1]:hi[1], lo[0]:hi[0], 4][m] = t[0, 6]
    return out
step = lambda a, b, x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1))
def uniform(im, bones):
    r = raster('Male_Adult_10'); y, x = r[..., 0], r[..., 1]; c = np.asarray(im.convert('RGB').resize((S, S), Image.LANCZOS)).astype(np.float32) / 255; hand = nd.maximum_filter(r[..., 3] > .5, 7) & (np.arange(S)[:, None] > .832 * S)
    lum = c @ [.299, .587, .114]; sat = c.max(2) - c.min(2); U = (np.arange(S)[None] + .5) / S; sleeve = np.broadcast_to((U < .305) | (U > .695), (S, S)); red = step(.30, .48, sat / (c.max(2) + .03)) * (c[..., 0] > c[..., 1] * 1.25) * ~hand; soft = nd.gaussian_filter(lum, 30) + .03; name = np.array(bones)[r[..., 4].astype(int)]
    legs = np.isin(name, [b for b in bones if 'Thigh' in b or 'Calf' in b]) | (name == 'Bip01_Pelvis') & (y < 96); shoe = np.isin(name, [b for b in bones if 'Foot' in b or 'Toe' in b]) & (y < 9.5) | (y > -1) & (y < 6.5)
    navy = np.array([.062, .098, .225]); folds = np.clip(lum / soft, .45, 2.0)[..., None]; white = np.array([.80, .82, .84]); out = c.copy()
    k = red[..., None]; out = out * (1 - k) + navy * (.45 + .62 * folds) * k; black = (step(.32, .20, lum) * (sat < .12) * (legs | (y < 0)) * ~shoe * ~hand)[..., None]; out = out * (1 - black) + navy * (.35 + .72 * folds) * black
    torso = ~hand & ~legs & (y > 0) & (red > .5); arm = sleeve; chest = torso & ~arm; collar = (y > 154) & (np.abs(x) < 10)
    yoke = step(133.4, 133.9, y) * chest * ~collar; piping = (np.abs(y - 132.3) < .55) * chest; j = nd.gaussian_filter(yoke.astype(np.float32), .7)[..., None]; out = out * (1 - j) + white * np.clip(.42 + .58 * folds, .5, 1.12) * j; j = nd.gaussian_filter(piping.astype(np.float32), .6)[..., None]; out = out * (1 - j) + white * .95 * j
    st = (lum > .42) & (sat < .16) & ~shoe & ~hand; out[st] = np.clip(c[st] * 1.05, 0, 1) # the stripes stay
    rosy = (sat > .08) & ~hand & (red < .5) & ~shoe & (y > 0); out[rosy] = lum[rosy, None] * np.array([.97, .98, 1.0]); trim = shoe & (red > .3); out[trim] = navy * 1.6
    return np.clip(out, 0, 1), hand
def norm(n, k, size): im = tga(n, k); return im.convert('RGB').resize(size, Image.LANCZOS)
b64 = lambda im, f, **q: (lambda b: (im.save(b, f, **q), base64.b64encode(b.getvalue()).decode())[1])(io.BytesIO())
D = json.load(open(O + 'people.json')); skin = lambda h: np.median(h[int(.72*S/2)+int(S*.13):int(S*.40), int(S*.42):int(S*.58)].reshape(-1, 3), 0); total = 0
for b in D['bodies']:
    head = np.asarray(tga(b['head'], 'head_color').convert('RGB').resize((S, S), Image.LANCZOS)).astype(np.float32) / 255
    if b['cloth'] == 'Male_Adult_10': body, hand = uniform(tga('Male_Adult_10', 'body_color'), D['bones'])
    else: body = np.asarray(tga(b['cloth'], 'body_color').convert('RGB').resize((S, S), Image.LANCZOS)).astype(np.float32) / 255; hand = nd.maximum_filter(raster(b['cloth'])[..., 3] > .5, 7)
    if b['name'] == 'boy_a': # his skin is the most orange of all: bring it to the others
        k = step(.06, .16, head.max(2) - head.min(2))[..., None]; head = head * (1 - k) + np.clip(head * [.98, 1.03, 1.22], 0, 1) * k
    face = head[int(S*.36):int(S*.40), int(S*.40):int(S*.60)].reshape(-1, 3).mean(0); hs = body[hand & (body.max(2) - body.min(2) > .12) & (body.mean(2) > .3)]; ratio = np.clip(face / np.median(hs, 0), .7, 1.4) if b['cloth'] != b['head'] or b['name'] == 'boy_a' else 1
    body = np.where(hand[..., None], np.clip(body * ratio, 0, 1), body); atlas = np.concatenate([body, head], 1); im = Image.fromarray((atlas * 255 + .5).astype(np.uint8)); im.save(f"shots/z-atlas-{b['name']}.jpg", quality=90)
    nm = Image.new('RGB', (S, S // 2)); nm.paste(norm(b['cloth'], 'body_normal', (S//2, S//2)), (0, 0)); nm.paste(norm(b['head'], 'head_normal', (S//2, S//2)), (S//2, 0)); hair = tga(b['head'], 'opacity_color').convert('RGBA').resize((S, S), Image.LANCZOS)
    a = np.asarray(hair).copy(); lum = a[..., :3].astype(np.float32).mean(2, keepdims=True); a[..., :3] = np.clip(a[..., :3] * .35 + lum * .65 * np.array([.98, .94, .92]), 0, 255); hair = Image.fromarray(a)
    b['img'] = b64(im, 'JPEG', quality=88); b['nm'] = b64(nm, 'JPEG', quality=86); b['hair'] = b64(hair, 'WEBP', quality=82); print(b['name'], 'face', face.round(2), len(b['img'])//1000, len(b['nm'])//1000, len(b['hair'])//1000)
js = 'window.__PEOPLE=' + json.dumps(D, separators=(',', ':')) + ';'; open('public/people.js', 'w').write(js); print(round(len(js) / 1e6, 1), 'MB')
