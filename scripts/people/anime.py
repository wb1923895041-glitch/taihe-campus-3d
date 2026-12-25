"""Anime figures for the site: heads, hair and faces of the VRoid sample characters (CC0), on the tracksuit, hands and motions of the
Rocketbox figures that public/people.js held before (MIT). Two steps:
  python3 scripts/people/anime.py <folder of madjin/vrm-samples> <old people.js> <work folder>
  node scripts/people/lods.mjs <work folder>          (fewer triangles for people further away, writes public/people.js)
The old people.js: git show 791aac9:public/people.js"""
import base64, glob, io, json, struct, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
SRC, OLD, OUT = sys.argv[1:4]
# name, sex, head (VRM), hair (VRM), clothes (old body), hair colour, size of the head
PEOPLE = [
  ['boy_a', 'm', 'Sakurada_Fumiriya', None, 'boy_a', (74, 68, 70), 1.0], ['boy_b', 'm', 'HairSample_Male', None, 'boy_a', (46, 41, 56), 1.0],
  ['girl_a', 'f', 'Sendagaya_Shino', None, 'girl_a', (50, 46, 52), 1.0], ['girl_b', 'f', 'Sendagaya_Shibu', None, 'girl_a', (58, 50, 48), 1.0], ['girl_c', 'f', 'Vivi', None, 'girl_a', (76, 64, 59), 1.10],
  ['teacher_m', 'm', 'Sakurada_Fumiriya', 'Vita', 'teacher_m', (40, 37, 40), 1.0], ['teacher_f', 'f', 'HairSample_Female', None, 'teacher_f', (62, 48, 44), 1.0],
  ['girl_d', 'f', 'Victoria_Rubin', None, 'girl_a', (68, 58, 55), 1.10]]
# how the figure differs from the Rocketbox one: torso (wide, high, deep), legs (long, round), arms (long, round)
SHAPE = {'boy_a': ((.84, .88, .88), (1.02, .86), (.93, .86)), 'girl_a': ((.80, .90, .88), (.985, .84), (.94, .82)), 'teacher_m': ((.88, .92, .92), (1.02, .92), (.95, .92)), 'teacher_f': ((.86, .92, .92), (1.0, .90), (.95, .88))}
SKIN, HAIR, GLASS, EYE, DECAL = 2, 3, 4, 5, 6
W, H = 2048, 1024
# places in the picture of a head: x, y, width, height
TILE = {'Face_00': (0, 0, 768, 768), 'FaceEyeline': (0, 776, 760, 190), 'EyeIris': (776, 0, 500, 250), 'EyeHighlight': (776, 258, 500, 250), 'FaceEyelash': (776, 516, 500, 124), 'FaceBrow': (776, 648, 500, 124), 'FaceMouth': (776, 780, 236, 236), 'EyeWhite': (1020, 780, 240, 120), 'Hair_1': (1288, 0, 370, 1024), 'HairBack': (1670, 0, 378, 500), 'Hair_2': (1670, 512, 378, 512)}
ORDER = ['Face_00', 'EyeWhite', 'FaceMouth', 'EyeIris', 'FaceEyeline', 'FaceEyelash', 'FaceBrow', 'EyeHighlight', 'HairBack']

def b64(a): return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
def dec(s, t): return np.frombuffer(base64.b64decode(s), t)

class Vrm:
    def __init__(s, name):
        b = open(glob.glob(f'{SRC}/vroid/**/{name}.vrm', recursive=True)[0], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]
        s.name, s.j, s.b = name, json.loads(b[20:20 + n]), b[28 + n:]; j = s.j; s.vrm = j['extensions']['VRM']; assert s.vrm['meta']['licenseName'] == 'CC0', name
        s.up = {c: i for i, x in enumerate(j['nodes']) for c in x.get('children', [])}; s.bone = {h['bone']: h['node'] for h in s.vrm['humanoid']['humanBones']}
    def acc(s, i):
        a = s.j['accessors'][i]; c = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        if 'bufferView' not in a: return np.zeros((a['count'], c))
        v = s.j['bufferViews'][a['bufferView']]; t = {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[a['componentType']]; assert 'byteStride' not in v or v['byteStride'] == np.dtype(t).itemsize * c
        return np.frombuffer(s.b, t, a['count'] * c, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, c)
    def at(s, node):
        p = np.zeros(3)
        while node is not None: p += s.j['nodes'][node].get('translation', [0, 0, 0]); node = s.up.get(node)
        return p * [-100, 100, -100] # centimetres, facing +z
    def image(s, tex):
        i = s.j['images'][s.j['textures'][tex]['source']]; v = s.j['bufferViews'][i['bufferView']]; o = v.get('byteOffset', 0); return Image.open(io.BytesIO(s.b[o:o + v['byteLength']])).convert('RGBA')
    def shape(s, preset): return next(g['binds'][0]['index'] for g in s.vrm['blendShapeMaster']['blendShapeGroups'] if g['presetName'] == preset)

def tile_of(mat, hairs):
    if 'EyeExtra' in mat: return None
    for k in ORDER:
        if k in mat: return k
    return ('Hair_1' if mat == hairs[0] else 'Hair_2') if '_Hair_' in mat else None

def head_parts(v, want):
    """triangles of face, neck and hair: position, normal, uv, kind, three shapes of the face, gaze, sway, tile"""
    j, joint, out = v.j, v.at(v.bone['head']), []; neck = v.at(v.bone['neck']); hairs = [m['name'] for m in j['materials'] if '_Hair_' in m['name']]; blink, oh, smile = (v.shape(p) for p in ('blink', 'a', 'fun'))
    for m in j['meshes']:
        for p in m['primitives']:
            mat = j['materials'][p['material']]['name']; body = '_Body_' in mat; T = 'Face_00' if body else tile_of(mat, hairs)
            if T is None: continue
            hairy = T.startswith('Hair')
            if hairy != ('hair' in want) and not ('hair' in want and 'face' in want): continue
            if mat in DROP.get(v.name, ()): continue
            a = p['attributes']; ix = v.acc(p['indices'])[:, 0].astype(int); P = v.acc(a['POSITION']) * [-100, 100, -100] - joint; N = v.acc(a['NORMAL']) * [-1, 1, -1]; U = v.acc(a['TEXCOORD_0']).astype(float); D = np.zeros((len(P), 3, 3)); tri = ix.reshape(-1, 3)
            if 'targets' in p:
                for k, q in enumerate((blink, oh, smile)): D[:, k] = v.acc(p['targets'][q]['POSITION']) * [-100, 100, -100]
                D[:, 2] *= np.clip((-(P[:, 1] - 1.5)) / 1.5, 0, 1)[:, None] # only the mouth smiles
            if body: # the neck, down to where the collar hides it; what lies under the hair stays out
                keep = (P[tri][..., 1].min(1) > neck[1] - joint[1] - 5) & (np.abs(P[tri][..., 0]).max(1) < 5.8) & (P[tri][..., 1].max(1) < 6); tri = tri[keep]; g = np.clip((P[:, 1] + 7) / 9, 0, 1); U = np.stack([np.full(len(P), .5), .985 - .03 * g], 1)
            if not len(tri): continue
            if v.name == 'HairSample_Female' and hairy and np.abs(P[tri][..., 0]).max() > 12.5: continue # cat's ears and bunches: not in front of a class
            use, ix = np.unique(tri, return_inverse=True); ix = ix.reshape(-1, 3); P, N, U, D = P[use], N[use], U[use], D[use]
            if body: low = np.clip((-P[:, 1] - 6.5) / 5, 0, 1); P = P * np.stack([1 - .25 * low, np.ones(len(P)), 1 - .3 * low], 1)
            kind = HAIR if hairy else SKIN if T == 'Face_00' else EYE if T in ('EyeWhite', 'FaceMouth', 'EyeIris') else DECAL
            c = np.array([0, 5., 1.]); R = P - c; R /= np.linalg.norm(R, axis=1)[:, None]
            if kind == SKIN and not body: f = np.clip((P[:, 2] + 1) / 5, 0, 1)[:, None] * .7; N = N * (1 - f) + R * f # broad, calm light on the face
            if kind == HAIR: N = N * .45 + R * .55
            if kind in (EYE, DECAL): N = np.tile([0, .15, 1.], (len(P), 1))
            N = N / np.maximum(np.linalg.norm(N, axis=1), 1e-6)[:, None]; gaze = np.full(len(P), 1. if T in ('EyeIris', 'EyeHighlight') else 0.); sway = np.clip((-P[:, 1] + 1) / 28, 0, 1) if kind == HAIR and T != 'HairBack' else np.zeros(len(P))
            x, y, w, h = TILE[T]; U = np.clip(U, .004, .996) * [w, h] + [x, y]; U = np.stack([U[:, 0] / W, 1 - U[:, 1] / H], 1)
            out.append(dict(p=P, n=N, u=U, k=np.full(len(P), kind), d=D, g=gaze, s=sway, f=ix, body=body, front=T))
    return out

DROP = {'Vita': {'F00_000_Hair_00_HAIR_02', 'F00_000_Hair_00_HAIR_03'}}
lum = lambda a: a[..., :3] @ [.299, .587, .114]

def picture(face, hair, tint):
    """one picture for a head; hair and brows in natural colours"""
    A = np.zeros((H, W, 4), np.float32); mats = {}
    for v in (face, hair):
        hs = [m['name'] for m in v.j['materials'] if '_Hair_' in m['name']]; props = {m['name']: m['vectorProperties'] for m in v.vrm['materialProperties']}
        for m in v.j['materials']:
            T = tile_of(m['name'], hs); t = m['pbrMetallicRoughness'].get('baseColorTexture')
            if T is None or t is None or T.startswith('Hair') != (v is hair) and face is not hair: continue
            if T not in mats: mats[T] = (v.image(t['index']), np.array(props[m['name']].get('_Color', [1, 1, 1, 1])), m['name'], v)
    for T, (im, col, mat, v) in mats.items():
        x, y, w, h = TILE[T]; a = np.asarray(im.resize((w, h), Image.LANCZOS)).astype(np.float32) / 255; c = a[..., :3].copy(); al = a[..., 3]
        solid = al > .5; l = lum(c)
        if T.startswith('Hair'):
            accent = T == 'Hair_2' and mat in KEEP.get(v.name, ())
            if not accent: g = l / np.percentile(l[solid], 88); g = np.clip(g, .25, 1.6) ** (.75 if T != 'HairBack' else .6); c = g[..., None] * np.array(tint) / 255
            else: c = c * col[:3]
            if T != 'HairBack': al = np.ones_like(al) if al.min() > .3 else al
        elif T in ('FaceEyeline', 'FaceEyelash', 'FaceBrow'): c = c * (np.array(tint) / 255 * (.55 if T != 'FaceBrow' else 1.0))
        elif T == 'EyeIris': k = l[..., None]; c = c * .62 + (k * np.array([1.12, .86, .66])) * .38 * 1.0 # eyes calmer, towards brown
        elif T == 'EyeWhite': c = c * .96; al = np.ones_like(al)
        elif T in ('Face_00', 'FaceMouth'): al = np.ones_like(al)
        if (al < .02).any() and (al > .5).any(): # no dark fringe round the edges
            i = nd.distance_transform_edt(al < .5, return_distances=False, return_indices=True); c = np.where((al < .5)[..., None], c[tuple(i)], c)
        pad = 6; q = np.pad(np.dstack([c, al]), ((pad, pad), (pad, pad), (0, 0)), 'edge'); y0, x0 = max(0, y - pad), max(0, x - pad); y1, x1 = min(H, y + h + pad), min(W, x + w + pad); A[y0:y1, x0:x1] = q[y0 - y + pad:y1 - y + pad, x0 - x + pad:x1 - x + pad]
    x, y, w, h = TILE['Face_00']; skin = np.median(A[int(y + h * .16):int(y + h * .3), int(x + w * .4):int(x + w * .6), :3].reshape(-1, 3), 0)
    return Image.fromarray((np.clip(A, 0, 1) * 255 + .5).astype(np.uint8)), skin
KEEP = {'Sendagaya_Shino': {'F00_000_Hair_00_HAIR_02'}, 'Sendagaya_Shibu': {'F00_000_Hair_00_HAIR_02'}}

t = open(OLD).read(); D = json.loads(t[t.index('=') + 1:].strip().rstrip(';')); names = D['bones']; par = D['parents']; nb = len(names); old = {b['name']: b for b in D['bodies']}
def jpeg(im, q): f = io.BytesIO(); im.save(f, 'JPEG', quality=q, subsampling=0); return base64.b64encode(f.getvalue()).decode()

def clothes(name):
    b = old[name]; S = 1024; im = np.asarray(Image.open(io.BytesIO(base64.b64decode(b['img'])))).astype(np.float32) / 255; im = im[:, :S].copy(); nm = Image.open(io.BytesIO(base64.b64decode(b['nm']))).crop((0, 0, 512, 512))
    # hands and legs: the light and dark of the photograph only softly, their colour comes from the face
    l = lum(im); skin = nd.gaussian_filter(((im[..., 0] - im[..., 2] > .10) & (l > .30) & (im[..., 0] > im[..., 1] * 1.08)).astype(np.float32), 1.5) > .4
    V, U_ = (np.arange(S)[:, None] + .5) / S, np.abs((np.arange(S)[None] + .5) / S - .5)
    if name == 'teacher_f': skin &= (l > .42) & ((V < .27) & (U_ > .30) | (V > .13) & (V < .275) & (U_ > .19)) | (l > .30) & (V > .715) & (U_ > .2) # the jacket is nearly as brown as a hand
    if name == 'boy_a': skin &= np.arange(S)[:, None] > S * .83
    if name == 'teacher_f': hem = nd.gaussian_filter(((V > .70) & (V < .82) & (U_ < .17) & ~skin).astype(np.float32), 2)[..., None]; im = im * (1 - hem) + np.median(im[int(S * .55):int(S * .68), int(S * .06):int(S * .28)].reshape(-1, 3), 0) * hem # the dark lining showed at the hem of the skirt
    w = nd.gaussian_filter(skin.astype(np.float32), 24) + 1e-3; mean = nd.gaussian_filter(l * skin, 24) / w; g = np.clip(1 + (l / np.maximum(mean, .05) - 1) * .45, .6, 1.2) * .82
    base = np.array([1., 1., 1.]) if name != 'teacher_f' else np.array([1, 1, 1.]); im = np.where(skin[..., None], g[..., None] * base, im)
    return dict(img=jpeg(Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)), 92), nm=jpeg(nm, 88)), skin
CLOTH = {}; LEGS = {}
for n in ('boy_a', 'teacher_m', 'teacher_f'): CLOTH[n], LEGS[n] = clothes(n)

def figure(name, sex, facen, hairn, clothn, tint, hs):
    b = old[clothn]; W0 = np.linalg.inv(dec(b['inv'], '<f4').reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)); J = W0[:, :3, 3]; R = W0[:, :3, :3]; ix = {n[6:]: i for i, n in enumerate(names)}
    (wx, ky, wz), (ll, lg), (al, ag) = SHAPE[clothn]; T = np.diag([wx, ky, wz]); hip = J[ix['L_Thigh']][1]; lift = hip * (ll - 1) # taller by the longer legs
    new = np.zeros_like(J); M = np.zeros((nb, 3, 3)); torso = {0, *(ix[k] for k in ('Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'L_Clavicle', 'R_Clavicle', 'L_UpperArm', 'R_UpperArm', 'L_Thigh', 'R_Thigh'))}
    kid = lambda i: next((c for c in range(nb) if par[c] == i), None)
    for i in range(nb):
        n = names[i][6:]; leg = any(q in n for q in ('Thigh', 'Calf', 'Foot', 'Toe')); arm = any(q in n for q in ('UpperArm', 'Forearm')); hand = 'Hand' in n or 'Finger' in n; long, round_ = (ll, lg) if leg else (al, ag) if arm else (.88, .88)
        if i in torso: new[i] = [J[i][0] * wx, hip + (J[i][1] - hip) * ky + lift, J[i][2] * wz]
        else: p = par[i]; q = names[p][6:]; new[i] = new[p] + (J[i] - J[p]) * (ll if any(z in q for z in ('Thigh', 'Calf')) else al if any(z in q for z in ('UpperArm', 'Forearm')) else .88 if 'Hand' in q or 'Finger' in q else np.array([.92, 1, .92]))
        if leg and ('Foot' in n or 'Toe' in n): M[i] = np.diag([.92, 1, .92])
        elif leg or arm: c = kid(i); a = J[c] - J[i]; a /= np.linalg.norm(a); M[i] = np.eye(3) * round_ + np.outer(a, a) * (long - round_)
        elif hand: M[i] = np.eye(3) * .88
        else: M[i] = T
    P = dec(b['p'], '<i2').reshape(-1, 3) / 160.; nk = dec(b['n'], 'i1').reshape(-1, 4) / 127.; K = np.round(nk[:, 3] * 127 / 20).astype(int); U = dec(b['u'], '<u2').reshape(-1, 2) / 65535.; bi = dec(b['bi'], 'u1').reshape(-1, 4).astype(int); bw = dec(b['bw'], 'u1').reshape(-1, 4) / 255.; F = dec(b['f'], '<u2').reshape(-1, 3).astype(int)
    q = np.zeros_like(P); n = np.zeros_like(P); I = np.linalg.inv(M).transpose(0, 2, 1)
    for k in range(4): i = bi[:, k]; w = bw[:, k:k + 1]; q += w * (new[i] + np.einsum('vab,vb->va', M[i], P - J[i])); n += w * np.einsum('vab,vb->va', I[i], nk[:, :3])
    n /= np.maximum(np.linalg.norm(n, axis=1), 1e-6)[:, None]
    parts = []; keep = np.isin(K[F[:, 0]], (0, 1)); ff = F[keep]; use, r = np.unique(ff, return_inverse=True); zero = np.zeros((len(use), 3, 3))
    kk = K[use].copy(); uu = (U[use] * [1023, 1023]).astype(int); legs = LEGS.get('boy_a' if 'girl' in clothn else clothn)[1023 - uu[:, 1], uu[:, 0]]
    if clothn == 'teacher_f': kk[(kk == 0) & legs & (q[use][:, 1] < 60)] = 1
    lo = q[use][:, 1].min()
    parts.append(dict(p=q[use], n=n[use], u=U[use], k=kk, d=zero, g=np.zeros(len(use)), s=np.zeros(len(use)), f=r.reshape(-1, 3), bi=bi[use], bw=bw[use]))
    face = Vrm(facen); hair = Vrm(hairn) if hairn else face; hp = head_parts(face, ('face', 'hair') if not hairn else ('face',)); hp += head_parts(hair, ('hair',)) if hairn else []
    hj, nj, sp = new[ix['Head']], new[ix['Neck']], ix['Spine2']; base = hj + [0, .3, .2]; drop = np.array([0, 0, 0.])
    for h in hp:
        pp = h['p'] * hs; y = pp[:, 1]; b4, w4 = np.zeros((len(pp), 4), int), np.zeros((len(pp), 4)); b4[:, 0] = ix['Head']; b4[:, 1] = ix['Neck']; b4[:, 2] = sp
        if h['body']: t_ = np.clip((y + 7) / 7, 0, 1); w4[:, 0] = t_ ; w4[:, 1] = 1 - t_
        elif h['k'][0] == HAIR: t_ = np.clip((-y - 2) / 14, 0, 1) * .8; w4[:, 0] = 1 - t_; w4[:, 2] = t_ # long hair lies on the back and does not turn with the head all the way down
        else: w4[:, 0] = 1
        parts.append(dict(p=pp + base, n=h['n'], u=h['u'], k=h['k'], d=h['d'] * hs, g=h['g'], s=h['s'], f=h['f'], bi=b4, bw=w4))
    # glasses of the old figure, moved to the new eyes
    if clothn != 'teacher_f':
        gb = b; ge = K[F[:, 0]] == 4; gf = F[ge]; use, r = np.unique(gf, return_inverse=True); gp = P[use]; mid = (gp.min(0) + gp.max(0)) / 2; eye = np.concatenate([h['p'] for h in hp if h['front'] == 'EyeIris']) * hs + base; front = np.concatenate([h['p'] for h in hp if h['front'] == 'Face_00' and not h['body']]) * hs + base; bridge = front[(np.abs(front[:, 0]) < 1.2) & (np.abs(front[:, 1] - eye[:, 1].mean()) < 1)][:, 2].max(); sc = np.array([1.16, 1.12, 1.0]); g2 = (gp - mid) * sc; g2[:, 2] += bridge + 1.1 - g2[:, 2].max(); g2[:, 1] += eye[:, 1].mean() - .4; b4 = np.zeros((len(use), 4), int); b4[:, 0] = ix['Head']; w4 = np.zeros((len(use), 4)); w4[:, 0] = 1
        parts.append(dict(p=g2, n=nk[use][:, :3], u=np.zeros((len(use), 2)), k=np.full(len(use), 4), d=np.zeros((len(use), 3, 3)), g=np.zeros(len(use)), s=np.zeros(len(use)), f=r.reshape(-1, 3), bi=b4, bw=w4))
    at, Fs = 0, []
    for p in parts: Fs.append(p['f'] + at); at += len(p['p'])
    cat = {k: np.concatenate([p[k] for p in parts]) for k in ('p', 'n', 'u', 'k', 'd', 'g', 's', 'bi', 'bw')}; f = np.concatenate(Fs)
    rest = dec(b['rest'], '<f4').reshape(-1, 7).copy(); inv = np.zeros((nb, 16), np.float32)
    for i in range(nb):
        p = par[i]; rest[i, :3] = new[i] if p < 0 else R[p].T @ (new[i] - new[p]); m = np.eye(4); m[:3, :3] = R[i]; m[:3, 3] = new[i]; inv[i] = np.linalg.inv(m).T.reshape(-1)
    im, skin = picture(face, hair, tint); o = io.BytesIO(); im.save(o, 'WEBP', quality=90, alpha_quality=90, method=6); im.save(f'{OUT}/{name}.png')
    print(name, 'verts', len(cat['p']), 'tris', len(f), {int(k): int((cat['k'][f[:, 0]] == k).sum()) for k in np.unique(cat['k'])}, 'height', round(cat['p'][:, 1].max() - lo, 1), 'floor', round(lo, 1), 'skin', skin.round(2), 'webp', len(o.getvalue()) // 1000)
    return dict(name=name, sex=sex, cloth='boy_a' if 'girl' in clothn else clothn, H=float(cat['p'][:, 1].max() - lo), hip=float(rest[0, 1]), skin=[float(x) for x in skin], head=[float(x) for x in base], rest=b64(rest.astype('<f4')), inv=b64(inv), img=base64.b64encode(o.getvalue()).decode(), raw={**{k: b64(cat[k].astype('<f4')) for k in cat}, 't': b64(np.concatenate([np.full(len(p['p']), p.get('front') == 'HairBack') for p in parts]).astype('<f4'))}, f=b64(f.astype('<u4')))

bodies = [figure(*p) for p in PEOPLE]
json.dump(dict(bones=names, parents=par, clips=D['clips'], cloth=CLOTH, bodies=bodies), open(f'{OUT}/figures.json', 'w'))
