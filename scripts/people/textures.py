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
    global S
    S *= 2; a, h = uniform2(im, bones); S //= 2 # painted at twice the size, so that zip, stripes and seams come out smooth
    return a.reshape(S, 2, S, 2, 3).mean((1, 3)), h.reshape(S, 2, S, 2).mean((1, 3)) > .5
def uniform2(im, bones):
    r = raster('Male_Adult_10'); y, x = r[..., 0], r[..., 1]; c = np.asarray(im.convert('RGB').resize((S, S), Image.LANCZOS)).astype(np.float32) / 255; hand = nd.maximum_filter(r[..., 3] > .5, 13) & (np.arange(S)[:, None] > .832 * S)
    lum = c @ [.299, .587, .114]; sat = c.max(2) - c.min(2); U = (np.arange(S)[None] + .5) / S; sleeve = np.broadcast_to((U < .305) | (U > .695), (S, S)); red = step(.30, .48, sat / (c.max(2) + .03)) * (c[..., 0] > c[..., 1] * 1.25) * ~hand; soft = nd.gaussian_filter(lum, 60) + .03; name = np.array(bones)[r[..., 4].astype(int)]
    legs = np.isin(name, [b for b in bones if 'Thigh' in b or 'Calf' in b]) | (name == 'Bip01_Pelvis') & (y < 96); shoe = np.isin(name, [b for b in bones if 'Foot' in b or 'Toe' in b]) & (y < 9.5) | (y > -1) & (y < 6.5)
    navy = np.array([.068, .098, .205]); folds = 1 + .42 * (np.clip(lum / soft, .55, 1.6)[..., None] - 1); white = np.array([.80, .82, .84]); out = c.copy()
    k = red[..., None]; out = out * (1 - k) + navy * (.45 + .62 * folds) * k; black = (step(.32, .20, lum) * (sat < .12) * (legs | (y < 0)) * ~shoe * ~hand)[..., None]; out = out * (1 - black) + navy * (.35 + .72 * folds) * black
    torso = ~hand & ~legs & (y > 0) & (red > .5); arm = sleeve; chest = torso & ~arm; collar = (y > 154) & (np.abs(x) < 10)
    yoke = step(133.4, 133.9, y) * chest * ~collar; piping = (np.abs(y - 132.3) < .55) * chest; j = nd.gaussian_filter(yoke.astype(np.float32), .7)[..., None]; out = out * (1 - j) + white * np.clip(.42 + .58 * folds, .5, 1.12) * j; j = nd.gaussian_filter(piping.astype(np.float32), .6)[..., None]; out = out * (1 - j) + white * .95 * j
    st = (lum > .42) & (sat < .16) & ~shoe & ~hand; st = nd.gaussian_filter(nd.median_filter(st.astype(np.float32), 5), 1.2)[..., None]; out = out * (1 - st) + np.clip(c * 1.05, 0, 1) * st # the stripes stay
    rosy = (sat > .08) & ~hand & (red < .5) & ~shoe & (y > 0); out[rosy] = lum[rosy, None] * np.array([.97, .98, 1.0]); trim = shoe & (red > .3); out[trim] = navy * 1.6
    V = (np.arange(S)[:, None] + .5) / S; lum2 = out @ [.299, .587, .114]; sat2 = out.max(2) - out.min(2); hem = (V > .355) & (V < .44) & ((U < .31) | (U > .69)) & (lum2 < .3) & (sat2 < .1); out[hem] = navy * .9 # frayed black hems
    line = (V > .815) & (V < .85) & (out[..., 0] > out[..., 2] * 1.7) & (out[..., 1] < .3); out[line] = navy; lining = (V > .82) & (np.abs(U - .5) < .1); l3 = (c @ [.299, .587, .114]); lining &= (l3 < .62) | (c[..., 0] > c[..., 1] * 1.25); out[lining] = navy * (.75 + .6 * np.clip(l3[lining], 0, .7))[:, None]
    return np.clip(out, 0, 1), hand
def norm(n, k, size): im = tga(n, k); return im.convert('RGB').resize(size, Image.LANCZOS)
b64 = lambda im, f, **q: (lambda b: (im.save(b, f, **q), base64.b64encode(b.getvalue()).decode())[1])(io.BytesIO())
blur = lambda a, r: nd.gaussian_filter(a.astype(np.float32), (r, r, 0) if a.ndim == 3 else r)
rgb = lambda n, k: np.asarray(tga(n, k).convert('RGB').resize((S, S), Image.LANCZOS)).astype(np.float32) / 255
VV, UU = np.meshgrid((np.arange(S) + .5) / S, (np.arange(S) + .5) / S, indexing='ij')
LUM = np.array([.299, .587, .114])
def oval(o, a=.72, b=1.12): # the same as in build.mjs
    cu, cv, ru, up, down = o; return 1 - step(a, b, np.hypot((UU - cu) / ru, (VV - cv) / np.where(VV < cv, up, down)))
TONE = {'boy_a': [.80, .642, .55], 'boy_b': [.775, .615, .52], 'girl_a': [.845, .695, .61], 'girl_b': [.835, .68, .595], 'girl_c': [.82, .665, .58], 'teacher_m': [.785, .62, .525], 'teacher_f': [.815, .66, .575]}
def tone(im, skin, want):
    """skin brought to an even natural colour; its own light and dark stays"""
    cheek = ((np.abs(UU - .5) > .06) & (np.abs(UU - .5) < .13) & (VV > .34) & (VV < .42)); m = np.median(im[cheek], 0); k = skin[..., None]; return im * (1 - k) + np.clip(im * (np.array(want) / m), 0, 1) * k
def head_of(b):
    """the picture of a head: skull, ears and hair of one avatar, the face of another, black hair, brown eyes, no make-up"""
    n = b['name']; base = rgb(b['head'], 'head_color'); want = TONE.get(n); isl = (VV > .60) & (UU < .215) | (VV > .82) & (UU < .37) # eyes and mouth
    if want is None: return base
    def skinness(im): l = im @ LUM; warm = im[..., 0] - im[..., 2]; return step(.26, .44, blur(l, 1.2)) * step(.06, .13, warm) * ~((VV > .60) & (UU < .215) | (VV > .82) | (UU > .66) & (VV > .70))
    sk = skinness(base); out = tone(base, sk, want)
    if b.get('faces') and not b.get('own'):
        face = b['faces'][0][0]; f = rgb(face, 'head_color'); f = tone(f, np.maximum(skinness(f), oval(b['oval'], .8, 1.2)), want); m = oval(b['oval'], .66, 1.04)
        fringe = step(.40, .24, blur(base @ LUM, 1.0)) * step(.262, .235, VV); m = m * (1 - fringe) # locks on the forehead stay
        low = blur(out, 34) / np.maximum(blur(f, 34), 1e-3); f = np.clip(f * (1 + (np.clip(low, .8, 1.25) - 1) * (1 - oval(b['oval'], .3, 1.0))[..., None]), 0, 1); out = out * (1 - m[..., None]) + f * m[..., None]; e = rgb('Male_Adult_09', 'head_color'); out[isl] = e[isl]
    if n == 'girl_c': # ear studs, tattoo and necklace of the avatar
        for u, v, r in ((.249, .407, .016), (.746, .407, .016), (.195, .39, .04)): k = np.clip(1.8 - np.hypot(UU - u, VV - v) / r, 0, 1)[..., None]; out = out * (1 - k) + np.array(want) * (.80 if r < .02 else .9) * k
        k = (step(.50, .53, VV) * ~isl * ~((VV > .66) & (UU > .46 + (VV - .66) * -.4)) )[..., None]; out = out * (1 - k) + np.array(want) * .95 * k
    under = (step(.43, .47, VV) * step(.60, .54, VV) * step(.26, .18, np.abs(UU - .5)))[..., None] # chins cast their shadow themselves
    out = out * (1 - .65 * under) + np.array(want) * .94 * .65 * under
    face = oval([.5, .36, .165, .125, .165], .7, 1.1); l = out @ LUM; ear = np.minimum.reduce([np.hypot((UU - c) / .045, (VV - .36) / .075) for c in (.245, .755)]) < 1
    below = np.where(VV > .235, 1 - face, 1.) # brows and lashes are not hair
    hair = step(.50, .30, blur(l, .8)) * below * ~(ear & (out[..., 0] - out[..., 2] > .15)) * ~isl * ~((np.abs(UU - .5) < .17) & (VV > .40) & (VV < .70)); k = (hair > .8) & (VV < .3) & (l > .02); black = np.clip(l[..., None] * .092 / np.median(l[k]), .02, .22) * np.array([1.0, .975, .97]); out = out * (1 - hair[..., None]) + black * hair[..., None]
    if n.startswith('girl') or n == 'teacher_f': # eye shadow and lipstick go
        lids = np.exp(-(((np.abs(UU - .5) - .075) / .05) ** 2 + ((VV - .272) / .028) ** 2)) * step(.30, .45, out @ LUM); lips = np.exp(-((UU - .5) / .05) ** 2 - ((VV - .405) / .018) ** 2); l2 = (out @ LUM)[..., None]; w = np.array(want) / (np.array(want) @ LUM); out = out * (1 - .75 * lids[..., None]) + l2 * w * .75 * lids[..., None]; out = out * (1 - .45 * lips[..., None]) + l2 * w * np.array([1.06, .95, .97]) * .45 * lips[..., None]
    iris = np.clip(1.5 - np.hypot(UU - .2625, (VV - .932)) / .022, 0, 1)[..., None]; out = out * (1 - iris * .5 * step(.75, .45, (out @ LUM))[..., None]) # eyes nearly black
    if n[-1] in 'af' and not n.startswith('boy'): # red patches evened out
        l = (out @ LUM)[..., None]; k = (face * (1 - np.exp(-((UU - .5) / .06) ** 2 - ((VV - .405) / .022) ** 2)) * step(.35, .5, l[..., 0]))[..., None] * .6; out = out * (1 - k) + l * np.array(want) / (np.array(want) @ LUM) * k
    if n[:3] in ('boy', 'gir'): # young skin: folds, hollows and shine of the grown-up are levelled, brows, eyes and lips stay
        l = out @ LUM; f = oval([.5, .375, .19, .15, .20], .8, 1.1) * step(.34, .5, l) * (1 - .8 * np.exp(-((UU - .5) / .065) ** 2 - ((VV - .405) / .02) ** 2)); w = np.maximum(blur(f, 9), 0) + 1e-3; mid = blur(l * f, 9) / w; w2 = np.maximum(blur(f, 45), 0) + 1e-3; wide = blur(l * f, 45) / w2; keep = step(.10, .03, np.abs(l - mid)); fine = 1 + (np.clip(mid / np.maximum(l, .05), .8, 1.25) - 1) * .35 * keep; k = (f * .62)[..., None]; out = out * (1 + (np.clip(wide / np.maximum(mid, .05), .8, 1.3) * fine - 1)[..., None] * k)
        brow = np.exp(-((np.abs(UU - .5) - .085) / .05) ** 2 * .7 - ((VV - .238) / .018) ** 2)[..., None] * (.5 if n == 'girl_b' else .12); out = out * (1 - brow) + np.array(want) * .92 * brow # brows not plucked and drawn
        blush = np.exp(-(((np.abs(UU - .5) - .115) / .055) ** 2 + ((VV - .365) / .035) ** 2)) * f; out = out * (1 + blush[..., None] * np.array([.015, -.014, -.012]))
    return np.clip(out, 0, 1)
def face_normal(b):
    base = norm(b['head'], 'head_normal', (S // 2, S // 2))
    if not b.get('faces') or b.get('own'): return base
    m = Image.fromarray((oval(b['oval'], .7, 1.05) * 255).astype(np.uint8)).resize((S // 2, S // 2)); return Image.composite(norm(b['faces'][0][0], 'head_normal', (S // 2, S // 2)), base, m)
def cards(b):
    """single locks: black, with the bits of forehead under them in the colour of the skin"""
    t = tga(b['head'], 'opacity_color')
    if t is None: return Image.new('RGBA', (8, 8), (20, 19, 19, 0))
    a = np.asarray(t.convert('RGBA').resize((S, S), Image.LANCZOS)).astype(np.float32) / 255; c = a[..., :3]; l = c @ LUM
    if b['name'] not in TONE: a[..., :3] = np.clip(c * .35 + l[..., None] * .65 * np.array([.98, .94, .92]), 0, 1); return Image.fromarray((a * 255).astype(np.uint8))
    skin = (step(.42, .58, blur(l, 1.5)) * step(.10, .18, c[..., 0] - c[..., 2]) if b['name'] == 'girl_c' else np.zeros((S, S)))[..., None]; w = np.array(TONE[b['name']]); seen = a[..., 3] > .5; black = np.clip(l[..., None] * .088 / np.median(l[seen & (skin[..., 0] < .1)]), .045, .21) * np.array([1.0, .975, .97])
    a[..., :3] = black * (1 - skin) + np.clip(w * (l[..., None] / (w @ LUM)) , 0, 1) * skin; return Image.fromarray((a * 255 + .5).astype(np.uint8))
D = json.load(open(O + 'people.json')); skin = lambda h: np.median(h[int(.72*S/2)+int(S*.13):int(S*.40), int(S*.42):int(S*.58)].reshape(-1, 3), 0); total = 0
for b in D['bodies']:
    head = head_of(b)
    if b['cloth'] == 'Male_Adult_10': body, hand = uniform(tga('Male_Adult_10', 'body_color'), D['bones'])
    else: body = np.asarray(tga(b['cloth'], 'body_color').convert('RGB').resize((S, S), Image.LANCZOS)).astype(np.float32) / 255; hand = nd.maximum_filter(raster(b['cloth'])[..., 3] > .5, 7)
    face = head[int(S*.36):int(S*.40), int(S*.40):int(S*.60)].reshape(-1, 3).mean(0); hs = body[hand & (body.max(2) - body.min(2) > .12) & (body.mean(2) > .3)]; ratio = np.clip(face / np.median(hs, 0), .7, 1.4)
    body = np.where(hand[..., None], np.clip(body * ratio, 0, 1), body); atlas = np.concatenate([body, head], 1); im = Image.fromarray((atlas * 255 + .5).astype(np.uint8)); im.save(f"shots/z-atlas-{b['name']}.jpg", quality=90)
    nm = Image.new('RGB', (S, S // 2)); cloth = norm(b['cloth'], 'body_normal', (S//2, S//2)); nm.paste(cloth if b['cloth'] != 'Male_Adult_10' else Image.blend(cloth, Image.new('RGB', cloth.size, (128, 128, 255)), .38), (0, 0)); fn = face_normal(b); nm.paste(Image.blend(fn, Image.new('RGB', fn.size, (128, 128, 255)), .45 if b['name'][:3] in ('boy', 'gir') else 0), (S//2, 0)); hair = cards(b)
    b['img'] = b64(im, 'JPEG', quality=92); b['nm'] = b64(nm, 'JPEG', quality=86); b['hair'] = b64(hair, 'WEBP', quality=82); print(b['name'], 'face', face.round(2), len(b['img'])//1000, len(b['nm'])//1000, len(b['hair'])//1000)
for b in D['bodies']: b.pop('faces', 0); b.pop('own', 0); b.pop('oval', 0)
js = 'window.__PEOPLE=' + json.dumps(D, separators=(',', ':')) + ';'; open('public/people.js', 'w').write(js); print(round(len(js) / 1e6, 1), 'MB')
