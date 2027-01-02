"""The ground close to the eye, for src/world/neartex.ts: eight pictures of 1024 points, two by four, in public/taihe/ground.webp.
What is kept is not a colour but how much lighter or darker than its own mean a spot is (128 = as the mean), so the ground's own colours stay as
they are and from afar the pictures fade away by themselves.
  python3 scripts/ground/pack.py <folder with the scans>
Scans (Poly Haven, CC0): forrest_ground_03 (2K), forrest_ground_01, grass_path_3, sand_01, concrete_floor_worn_001 (1K); src/assets/asphalt.jpg.
The paving stones are laid here, with the grain of the concrete scan."""
import sys, glob, os
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
src, N = sys.argv[1], 1024
def load(name, size=N):
    f = glob.glob(os.path.join(src, '**', name), recursive=True)[0] if not os.path.exists(name) else name
    return np.asarray(Image.open(f).convert('RGB').resize((size, size), Image.LANCZOS), np.float32) / 255
def soft(a, r):  # blurred, the picture going round
    k = np.fft.fftfreq(a.shape[0])[:, None] ** 2 + np.fft.fftfreq(a.shape[1])[None] ** 2
    g = np.exp(-2 * (np.pi * r) ** 2 * k)
    return np.stack([np.fft.ifft2(np.fft.fft2(a[..., c]) * g).real for c in range(a.shape[-1])], -1)
def ratio(a, r, keep, gain, chroma=0.6):  # against the blurred picture; `keep`: how much of the large patches stays
    s, m = soft(a, r), a.mean((0, 1)); base = s * (1 - keep) + m * keep; q = a / np.maximum(base, 0.02); l = q.mean(-1, keepdims=True); q = l + (q - l) * chroma
    q = 1 + (q - 1) * gain; return q / q.mean((0, 1))
rng = np.random.default_rng(5)
def noise(period, seed, n=N):  # smooth, going round
    r = np.random.default_rng(seed).random((period, period)); t = np.arange(n) * period / n; i = t.astype(int); f = t - i; f = f * f * (3 - 2 * f); j = (i + 1) % period
    a = r[i] * (1 - f[:, None]) + r[j] * f[:, None]; return a[:, i] * (1 - f) + a[:, j] * f
fbm = lambda p, s, o=5: sum(noise(min(p << k, N), s + k) * 0.5 ** k for k in range(o)) / sum(0.5 ** k for k in range(o))
def cracks(n, seed, wide=1.0):  # wandering lines, going round
    im = Image.new('L', (N * 2, N * 2)); d = ImageDraw.Draw(im); r = np.random.default_rng(seed)
    def run(x, y, a, l, w):
        for _ in range(int(l)):
            a += r.normal(0, 0.28); u, v = x + np.cos(a) * 9, y + np.sin(a) * 9
            for ox in (-2 * N, 0, 2 * N):
                for oy in (-2 * N, 0, 2 * N): d.line((x + ox, y + oy, u + ox, v + oy), fill=255, width=max(1, int(round(w * 2 * r.uniform(0.6, 1.4)))))
            x, y = u % (2 * N), v % (2 * N); w *= 0.995
            if r.random() < 0.02: run(x, y, a + r.choice([-1, 1]) * r.uniform(0.6, 1.3), l * 0.35, w * 0.7)
    for _ in range(n): run(r.random() * 2 * N, r.random() * 2 * N, r.random() * 6.3, r.integers(60, 190), wide)
    return np.asarray(im.resize((N, N), Image.BOX), np.float32)[..., None] / 255
conc = ratio(load('concrete_floor_worn_001_diff_1k.jpg'), 60, 0.3, 1.7, 0.4)
fine = ratio(load('grass_path_3_diff_1k.jpg'), 24, 0.0, 0.55, 0.3)
soil = ratio(load('forrest_ground_03_diff_2k.jpg', N), 90, 0.35, 1.5)
grass = ratio(load('forrest_ground_01_diff_1k.jpg'), 80, 0.25, 1.25, 0.7)
trod = ratio(load('grass_path_3_diff_1k.jpg'), 70, 0.3, 1.0, 0.6)
# cast concrete: trowel marks of the scan, sand showing where it is worn, stains, cracks
worn = np.clip((fbm(5, 40) - 0.5) * 5 + 0.3, 0, 1)[..., None]; stain = np.clip((fbm(4, 60) - 0.54) * 6, 0, 1)[..., None]
cast = conc * (1 - worn) + (conc * 0.4 + fine * 0.6) * worn; cast = cast * (1 - 0.13 * stain) * (0.94 + 0.12 * fbm(3, 80)[..., None]); cast = cast * (1 - 0.55 * cracks(5, 3, 0.8)); cast /= cast.mean((0, 1))
# tar: the stones of the scan, mended and unmended cracks
tar = ratio(load('src/assets/asphalt.jpg'), 70, 0.3, 1.25, 0.3)  # its broad cracks would come again every four metres: whole stretches from beside them are laid over
for a, b, by in [(470, 880, -322), (80, 175, 250)]:
    x = np.arange(N); m = (np.clip((x - a) / 14, 0, 1) * np.clip((b - x) / 14, 0, 1))[None, :, None]; tar = tar * (1 - m) + np.roll(tar, -by, 1) * m
tar *= 1 - 0.45 * cracks(3, 9, 0.8); tar *= 0.93 + 0.14 * fbm(4, 90)[..., None]; tar /= tar.mean((0, 1))
def stones(rects, tones, seed, gap, hue=None):  # rects in points; each stone gets its own tone, piece of scan, worn edges
    r = np.random.default_rng(seed); o = np.ones((N, N, 3), np.float32) * np.array([0.56, 0.55, 0.49]); yy, xx = np.mgrid[0:N, 0:N]
    joint = 0.85 + 0.5 * (fbm(64, seed + 9, 3) - 0.5); o *= joint[..., None]
    for x0, y0, w, h in rects:
        t = tones(x0, y0, r); a, b = r.integers(0, N, 2); xs, ys = np.arange(int(x0), int(x0 + w)), np.arange(int(y0), int(y0 + h)); g = conc[(ys + a) % N][:, (xs + b) % N] * 0.45 + fine[(ys + b) % N][:, (xs + a) % N] * 0.55
        dx = np.minimum(xs - x0, x0 + w - 1 - xs)[None], ; dx = dx[0]; dy = np.minimum(ys - y0, y0 + h - 1 - ys)[:, None]; e = np.minimum(np.broadcast_to(dx, g.shape[:2]), np.broadcast_to(dy, g.shape[:2])) - gap + (r.random() - 0.5)
        m = np.clip(e / 1.5, 0, 1)[..., None]; rim = 0.80 + 0.20 * np.clip(e / 5, 0, 1)[..., None]; slope = 1 + r.normal(0, 0.035) * np.linspace(-1, 1, len(xs))[None, :, None] + r.normal(0, 0.035) * np.linspace(-1, 1, len(ys))[:, None, None]
        ix = np.ix_(ys % N, xs % N); o[ix] = o[ix] * (1 - m) + g * np.array(t) * rim * slope * m
    dirt = np.clip((fbm(4, seed + 20) - 0.5) * 4, 0, 1)[..., None]; return o * (1 - 0.14 * dirt) * (0.95 + 0.1 * fbm(3, seed + 30)[..., None])
# 5: grey stones 30 x 30 cm among them a few laid anew, 2.4 m; 128 points a stone
grey = stones([(i * 128, j * 128, 128, 128) for j in range(8) for i in range(8)], lambda x, y, r: (lambda k: (k, k * 0.995, k * 0.975))((1.0 + r.normal(0, 0.055)) * (0.84 if r.random() < 0.05 else 1)), 11, 1.2)
# 6: small bricks 20 x 10 cm in herringbone, red with rows of yellow-grey, 1.6 m; 64 points to 10 cm
her = []
for j in range(-2, 18):
    for i in range(-2, 18):
        k = (i - j) % 4
        if k == 0: her.append((i * 64, j * 64, 128, 64))
        elif k == 3: her.append((i * 64, j * 64, 64, 128))
def red(x, y, r): k = 1 + r.normal(0, 0.08); return (1.22 * k, 0.94 * k, 0.84 * k) if r.random() < 0.94 else (1.02 * k, 0.9 * k, 0.8 * k)
herr = []; seen = set()
for x, y, w, h in her:
    q = (x % N, y % N, w)
    if q not in seen: seen.add(q); herr.append((x % N, y % N, w, h))
brick = stones(herr, red, 23, 1)
# 7: the strip for the blind, yellow, four bars to a stone of 30 cm; 1.2 m, 256 points a stone
blind = stones([(i * 256, j * 256, 256, 256) for j in range(4) for i in range(4)], lambda x, y, r: (lambda k: (1.18 * k, 1.0 * k, 0.62 * k))(1 + r.normal(0, 0.05)), 31, 2)
yy, xx = np.mgrid[0:N, 0:N]; u = (xx % 64 - 32) / 32; v = (yy % 256 - 128) / 128; bar = np.clip((0.62 - np.abs(u)) * 7, 0, 1) * np.clip((0.86 - np.abs(v)) * 12, 0, 1); lit = np.clip((0.62 - np.abs(u + 0.10)) * 7, 0, 1) * np.clip((0.86 - np.abs(v)) * 12, 0, 1)
blind *= (0.90 + 0.16 * bar - 0.30 * np.clip(bar * 0 + np.clip((0.74 - np.abs(u)) * 7, 0, 1) * np.clip((0.9 - np.abs(v)) * 12, 0, 1) - lit, 0, 1))[..., None]
out = np.zeros((N * 4, N * 2, 3), np.uint8)
for k, a in enumerate([soil, grass, trod, cast, tar, grey, brick, blind]):
    if k > 4: a = a / a.mean()
    y, x = k // 2 * N, k % 2 * N; out[y:y + N, x:x + N] = np.clip(a * 127.5 + 0.5, 0, 255); print(k, a.std((0, 1)).round(3), a.mean((0, 1)).round(3))
Image.fromarray(out).save('public/taihe/ground.webp', quality=82, method=6); Image.fromarray(out).resize((N, N * 2)).save('/tmp/w/ground_see.jpg')
print(os.path.getsize('public/taihe/ground.webp'))
