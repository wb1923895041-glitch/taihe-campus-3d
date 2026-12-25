"""Last step before publishing: makes the data files of public/ smaller without changing a single value, and cuts them so that two
connections can fetch them side by side. Safe to run again at any time (after pack_light, pack_room, pack_photos, room_albedo, people…).
  light, room   traced light: predicted from its neighbours and the channel before, the rest coded with rANS (src/core/volumes.ts undoes it)
  photo_*, roompics, trees   JPEG pictures get better code tables (mozjpeg, jpegtran-style): the decoded pixels stay identical, which is checked here
  people        motions as differences from one picture to the next; bodies in two files
  pip install numpy pillow mozjpeg-lossless-optimization"""
import base64, gzip, hashlib, io, json, pathlib, re, sys
import numpy as np
import mozjpeg_lossless_optimization as mozjpeg
from PIL import Image
root = pathlib.Path(__file__).resolve().parent.parent; pub = root / 'public'
b64 = lambda b: base64.b64encode(b).decode()
size = lambda f: f'{f.name} {f.stat().st_size / 1e6:.2f} MB'
STEP = [4, 8, 14, 24, 36, 54, 84, 132, 216]; LANES = 1024; BITS = 12

def write(name, text): f = pub / f'{name}.js'; f.write_text(text, encoding='utf8'); print(size(f))
def halves(name, var, b):
    s = b64(b); h = len(s) // 2
    write(name, f'(window.{var}??=[])[0]="{s[:h]}";'); write(name + '_2', f'(window.{var}??=[])[1]="{s[h:]}";')

def around(q):
    A = np.pad(q, ((1, 0),) * 3); return A[1:, 1:, :-1], A[1:, :-1, 1:], A[:-1, 1:, 1:], A[1:, :-1, :-1], A[:-1, 1:, :-1], A[:-1, :-1, 1:], A[:-1, :-1, :-1]

def tables(count):
    """counts → numbers that add up to 4096, nothing that occurs becomes 0"""
    s = count.sum()
    if not s: return np.r_[1 << BITS, np.zeros(len(count) - 1, int)]
    f = np.where(count > 0, np.maximum(1, np.floor(count * (1 << BITS) / s)), 0).astype(int)
    while (d := (1 << BITS) - f.sum()):
        k = np.argmax(f); f[k] += d if d > 0 else -min(-d, f[k] // 2)
    return f

def volumes(name, var, shape, channels):
    text = (pub / f'{name}.js').read_text()
    if '??=' in text: print(name, 'is packed already'); return
    nz, ny, nx = shape; raw = np.frombuffer(gzip.decompress(base64.b64decode(re.search(r'"([^"]+)"', text)[1])), np.uint8)
    a = (np.cumsum(raw.reshape(-1, nz, ny, nx).astype(np.int64), axis=3) & 255); step = [int(np.gcd.reduce(c.ravel())) or 1 for c in a]; q = np.stack([c // s for c, s in zip(a, step)])
    M = 128 if q.max() < 128 else 256
    ref = []; [ref.extend([-1] + [1] * (n - 1)) for n in channels]; assert len(ref) == len(q)
    lut = np.digitize(np.arange(12 * M * 2), STEP); W, S, C = [], [], []
    for i, c in enumerate(q):
        g = around(c); F = [x.ravel() for x in g]; s = 3 * (abs(g[0] - g[4]) + abs(g[2] - g[4]) + abs(g[1] - g[3]) + abs(g[0] - g[3]))
        if ref[i] > 0: r = q[i - 1]; h = around(r); F += [r.ravel()] + [x.ravel() for x in h]; s = s + 4 * abs(3 * r - h[0] - h[1] - h[2])
        F = np.stack(F + [np.ones(c.size, np.int64)], 1); w = np.rint(np.linalg.lstsq(F.astype(float), c.ravel().astype(float), rcond=None)[0] * 4096).astype(np.int64)
        p = np.clip((F @ w + 2048) >> 12, 0, M - 1); e = (c.ravel() - p + M // 2) % M - M // 2
        W.append(w.tolist()); S.append(np.where(e >= 0, 2 * e, -2 * e - 1)); C.append(i * 10 + lut[s.ravel()])
    S = np.concatenate(S); C = np.concatenate(C); n = len(S); f = np.stack([tables(x) for x in np.bincount(C * M + S, minlength=len(q) * 10 * M).reshape(-1, M)]); cum = np.cumsum(f, 1) - f
    # LANES coders take turns, all of them written backwards at once
    x = np.full(LANES, 1 << 16, np.uint64); out = []; fs = f[C, S].astype(np.uint64); cs = cum[C, S].astype(np.uint64)
    for at in range((n - 1) // LANES * LANES, -1, -LANES):
        k = min(LANES, n - at); F, B = fs[at:at + k], cs[at:at + k]; y = x[:k]; full = y >= (F << np.uint64(32 - BITS)); out.append((y[full] & np.uint64(65535)).astype(np.uint16)[::-1]); y = np.where(full, y >> np.uint64(16), y)
        x[:k] = ((y // F) << np.uint64(BITS)) + y % F + B
    words = np.concatenate(out)[::-1]; head = json.dumps({'nx': nx, 'ny': ny, 'nz': nz, 'M': M, 'lanes': LANES, 'step': step, 'ref': ref, 'w': W, 'cuts': STEP}, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4); blob = np.uint32(len(head)).tobytes() + head + f.astype('<u2').tobytes() + x.astype('<u4').tobytes() + words.astype('<u2').tobytes()
    halves(name, var, gzip.compress(blob, 9, mtime=0))

def jpeg(uri):
    """the same picture in fewer bytes"""
    if not uri.startswith('data:image/jpeg;base64,'): return uri
    old = base64.b64decode(uri[23:]); new = mozjpeg.optimize(old)
    if len(new) >= len(old): return uri
    assert np.array_equal(np.array(Image.open(io.BytesIO(old))), np.array(Image.open(io.BytesIO(new)))); return 'data:image/jpeg;base64,' + b64(new)

def js(text): return json.loads(text[text.index('=') + 1:].rstrip().rstrip(';'))

def photos():
    f = pub / 'photos.js'
    if not f.exists(): return
    for k, v in js(f.read_text()).items(): write('photo_' + k, f'(window.__PHOTOS??={{}}).{k}="{jpeg(v)}";')
    f.unlink()

def rooms():
    d = js((pub / 'roompics.js').read_text()); d['tiles'] = [t and jpeg(t) for t in d['tiles']]; d['pics'] = {k: jpeg(v) for k, v in d['pics'].items()}; write('roompics', 'window.__ROOMPICS=' + json.dumps(d, separators=(',', ':')) + ';')

def trees():
    """the leaf and bark pictures inside EZ-Tree; vite.config.ts takes them out of the program"""
    src = (root / 'node_modules/@dgreenheck/ez-tree/build/ez-tree.es.js').read_text(); used = {}
    names = dict(re.findall(r'(\w+|\$\w*) = "(data:image/[^"]+)"', src)); shade = set(re.findall(r'\bao: \w+\(([\w$]+),', src)) # ez-tree's own shading maps are not used here
    for k, v in names.items():
        if k not in shade: used[hashlib.sha256(v.encode()).hexdigest()[:10]] = jpeg(v)
    print(len(names), 'tree pictures,', len(used), 'used'); a, b = {}, {}
    for k, v in sorted(used.items(), key=lambda x: -len(x[1])): (a if sum(map(len, a.values())) <= sum(map(len, b.values())) else b)[k] = v
    for n, d in (('trees', a), ('trees_2', b)): write(n, 'Object.assign(window.__TREES??={},' + json.dumps(d, separators=(',', ':')) + ');')

def people():
    t = (pub / 'people.js').read_text(); d = js(t); nb = len(d['bones'])
    if '"dq"' in t: d['bodies'] += js((pub / 'people_2.js').read_text()) # packed before; a motion added since (people/addclip.mjs) is still plain
    def runs(b, kind, items): # differences from picture to picture, bytes of one weight together
        v = np.frombuffer(base64.b64decode(b), kind).reshape(-1, items); u = v.view({2: np.uint16, 4: np.uint32}[v.itemsize]); e = u.copy(); e[1:] = u[1:] - u[:-1]; s = e.astype({2: np.int16, 4: np.int32}[v.itemsize]); w = 8 * v.itemsize; z = ((s << 1) ^ (s >> (w - 1))).astype(u.dtype)
        return b64(gzip.compress(np.moveaxis(z.T[..., None].copy().view(np.uint8).reshape(items, -1, v.itemsize), 2, 0).tobytes(), 9, mtime=0))
    for clips in d['clips'].values():
        for c in clips.values():
            if 'q' in c: c['dq'] = runs(c.pop('q'), np.int16, nb * 4); c['dp'] = runs(c.pop('p'), np.float32, 3)
    for c in d['cloth'].values(): # the heads are WebP and stay as they are
        for k in ('img', 'nm'): c[k] = jpeg('data:image/jpeg;base64,' + c[k])[23:]
    B = d['bodies']; h = len(B) // 2; d['bodies'] = B[:h]
    write('people', 'window.__PEOPLE=' + json.dumps(d, separators=(',', ':')) + ';'); write('people_2', 'window.__PEOPLE2=' + json.dumps(B[h:], separators=(',', ':')) + ';')

volumes('light', '__LIGHT', (104, 16, 188), [4] + [3] * 15); volumes('room', '__ROOM', (46, 14, 208), [3] * 18); photos(); rooms(); trees(); people()
