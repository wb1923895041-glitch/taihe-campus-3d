"""Turns the four-view character sheets into skinned 3-D people.
Front view gives widths, side view gives depths; arms are swept along their own axis; everything is blended into one
field and meshed at three finenesses. Colours stay in the pictures: every vertex knows where front, back and side show it."""
import sys, json, base64, io
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from skimage.measure import marching_cubes
sys.path.insert(0, 'scripts')
from people_cut import views, NAMES, HEIGHT

DY = 0.004
def runs(row):
    d = np.diff(np.concatenate([[0], row.astype(np.int8), [0]])); return list(zip(np.nonzero(d == 1)[0], np.nonzero(d == -1)[0]))
sm = lambda a, s: nd.gaussian_filter1d(a, s / DY, mode='nearest')
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def smin(a, b, k): h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)

def person(name):
    H = HEIGHT[name]; im, (mf, ms, mb, ml) = views(name); tb = [(np.nonzero(m)[0].min(), np.nonzero(m)[0].max()) for m in (mf, ms, mb, ml)]
    P = (tb[0][1] - tb[0][0] - 8) / H; top = [t[0] for t in tb]        # pixels per metre
    ys = np.arange(0, H + 0.02, DY); K = len(ys)
    row = lambda v, y: int(np.clip(round(top[v] + (H - y) * P), 0, im.shape[0] - 1))
    # centre lines: the head decides
    def headmid(m, v): r = [runs(m[row(v, H * k)]) for k in (0.955, 0.965, 0.975)]; q = [max(x, key=lambda t: t[1] - t[0]) for x in r]; return np.mean([(a + b) / 2 for a, b in q])
    cxF, cxB = headmid(mf, 0), headmid(mb, 2)
    # torso and legs from the front
    a = np.full(K, np.nan); cx = np.zeros(K); legs = np.full((K, 2, 2), np.nan); wide = np.zeros(K); gap = np.zeros(K, bool)
    lum = im.mean(2); bgl = np.median(lum[:60])
    for i, y in enumerate(ys):
        r = [((p - cxF) / P, (q - cxF) / P) for p, q in runs(mf[row(0, y)]) if q - p > 6]
        if not r: continue
        mid = [t for t in r if t[0] < 0.03 and t[1] > -0.03]
        if mid: t = max(mid, key=lambda t: t[1] - t[0]); a[i] = (t[1] - t[0]) / 2; cx[i] = (t[0] + t[1]) / 2; wide[i] = a[i]
        if y < H * 0.50:                                               # between the legs the backdrop shows
            line = lum[row(0, y)]; c0 = int(cxF - 0.05 * P); seg = line[c0:c0 + int(0.10 * P)] > bgl - 40
            g = [t for t in runs(seg) if t[1] - t[0] > 4]
            body = [t for t in r if abs((t[0] + t[1]) / 2) < 0.2]
            if g and body:
                g = max(g, key=lambda t: t[1] - t[0]); lo, hi = min(t[0] for t in body), max(t[1] for t in body)
                lo, hi = max(lo, -0.24), min(hi, 0.24); gap[i] = True; legs[i] = [[lo, (c0 + g[0] - cxF) / P], [(c0 + g[1] - cxF) / P, hi]]
    ny = lambda k: int(k * H / DY)
    crotch = max(i for i in range(ny(0.30), ny(0.5)) if gap[i]) if gap[ny(0.30):ny(0.5)].any() else ny(0.45)
    crotch = min(crotch, ny(0.41))
    # where the arms leave the body: the lowest row (above the hips) at which the middle run suddenly gets wide
    pit = next(i for i in range(ny(0.55), ny(0.85)) if wide[i] > np.nanmedian(wide[ny(0.56):ny(0.62)]) * 1.22)
    apit = np.median(wide[pit - 14:pit - 3]); chest = a.copy()
    sh = max(i for i in range(pit, ny(0.9)) if wide[i] > apit * 0.98)   # shoulder line
    for i in range(pit - 3, K): chest[i] = min(np.nan_to_num(a[i], nan=0), apit * (1 - 0.10 * step(pit, sh, i)))
    cx[pit - 3:] = np.nan_to_num(cx[pit - 3:]) * 0.4
    # depths from the side (person looks to the right)
    def side(m, v, flip):
        zf, zb = np.full(K, np.nan), np.full(K, np.nan); tail = np.full((K, 2), np.nan)
        base = np.mean([np.mean(max(runs(m[row(v, H * k)]), key=lambda t: t[1] - t[0])) for k in np.linspace(0.60, 0.72, 9)])
        for i, y in enumerate(ys):
            r = [((p - base) / P, (q - base) / P) for p, q in runs(m[row(v, y)]) if q - p > 5]
            if flip: r = [(-q, -p) for p, q in r]
            if not r: continue
            t = max(r, key=lambda t: min(t[1], 0.2) - max(t[0], -0.10)); zb[i], zf[i] = t
            back = [q for q in r if q[1] < t[0]]
            if back and y > H * 0.7: tail[i] = back[0]
        return zf, zb, tail, base
    zf, zb, tail, baseR = side(ms, 1, False); _, _, _, baseL = side(ml, 3, True)
    for v in (chest, cx, zf, zb): ok = ~np.isnan(v); v[:] = np.interp(np.arange(K), np.nonzero(ok)[0], v[ok])
    # hair that stands off the head (tail, bun) becomes a part of its own
    skull = 0.198 * H / 1.65; hd = ys > H * 0.865; face = sm(zf, 0.03); zc = zb.copy()
    has = name in ('girl', 'teacher_f')
    if has:
        lim = np.maximum(face - skull, -9); nape = np.interp(ys, [H * 0.80, H * 0.855, H * 0.90, H * 0.94, H], [zb[ny(0.79)], face[ny(0.855)] - 0.125, face[ny(0.9)] - 0.175, face[ny(0.94)] - skull, -9])
        zc = np.where(ys > H * 0.80, np.maximum(zb, np.maximum(lim, nape)), zb)
        for i in range(ny(0.70), K):
            if np.isnan(tail[i, 0]) and zb[i] < zc[i] - 0.006: tail[i] = (zb[i], zc[i] + 0.012)
    hem = ny(dict(boy=0.457, girl=0.472, teacher_m=0.474, teacher_f=0.504)[name])   # read off the pictures
    # smooth, but keep the step at the hem of the jacket
    def soft(v, s, cut): return np.concatenate([sm(v[:cut], s), sm(v[cut:], s)])
    A = soft(chest, 0.006, hem); CX = soft(cx, 0.01, hem); ZF = soft(zf, 0.004, hem); ZB = soft(zc, 0.006, hem)
    # the hand hangs in front of the thigh in the side view: take it off
    lo, hi = ny(0.33), hem - 2; ZF[lo:hi] = np.minimum(ZF[lo:hi], np.interp(np.arange(lo, hi), [lo, hi], [ZF[lo], min(ZF[hi - 3], ZF[hi + 4] - 0.008)]) + 0.004)
    # legs
    L = np.zeros((K, 2, 2)); idx = np.nonzero(gap & (np.arange(K) <= crotch) & (np.arange(K) > ny(0.075)))[0]
    for s in range(2):
        for e in range(2): L[:, s, e] = sm(np.interp(np.arange(K), idx, nd.median_filter(legs[idx, s, e], 9)), 0.012)
    lz0, lz1 = ZB.copy(), ZF.copy(); ank = ny(0.075)
    lz0[:ank] = lz0[ank]; lz1[:ank] = lz1[ank]
    # arms: a straight axis from the shoulder to the finger tips, widths measured square to it
    arms = []
    for s in (-1, 1):
        ysM, xsM = np.nonzero(mf); X = (xsM - cxF) / P * s; Y = H - (ysM - top[0]) / P; out = X > apit + 0.05
        tipi = np.argmin(Y[out] - X[out] * 0.4); tip = np.array([X[out][tipi], Y[out][tipi]]); S = np.array([apit * 0.80, ys[sh] - 0.045])
        d = tip - S; ln = np.hypot(*d); d /= ln; q = np.array([-d[1], d[0]])      # q points outward/up
        if q[0] < 0: q = -q
        N = 90; t = np.linspace(0, ln, N); c = np.zeros(N); r = np.zeros(N)
        for k in range(N):
            o = S + d * t[k]; us = np.arange(-0.14, 0.14, 0.001); px = np.round((o[0] + q[0] * us) * s * P + cxF).astype(int); py = np.round(top[0] + (H - o[1] - q[1] * us) * P).astype(int)
            on = mf[np.clip(py, 0, mf.shape[0] - 1), np.clip(px, 0, mf.shape[1] - 1)]; g = [w for w in runs(on)]
            if g: w = min(g, key=lambda w: abs((us[w[0]] + us[w[1] - 1]) / 2) - 0.2 * (w[1] - w[0]) * 0.001); c[k] = (us[w[0]] + us[w[1] - 1]) / 2; r[k] = (w[1] - w[0]) * 0.0005
            out_edge = us[w[1] - 1] if g else 0
            if k == 0: edge = []
            edge.append(out_edge)
        edge = np.array(edge); free = next(k for k in range(5, N) if all(r[k:k + 4] < 0.075) and t[k] > 0.12)
        r0 = r[free + 2]; 
        for k in range(free + 2): r[k] = r0 * (1 + 0.10 * (1 - k / (free + 2))); c[k] = min(edge[k] - r[k], 0.05)
        c, r = nd.gaussian_filter1d(c, 1.2), nd.gaussian_filter1d(r, 1.0)
        # skin begins where the hand does
        hs = None
        for k in range(int(N * 0.6), N):
            o = S + d * t[k] + q * c[k]; p = im[int(top[0] + (H - o[1]) * P), int(o[0] * s * P + cxF)]
            if p[0] > p[2] * 1.18 and p[0] > 120 and (name != 'teacher_f' or p[0] > p[1] * 1.25): hs = k; break
        hs = hs or int(N * 0.8); arms.append(dict(s=s, S=S, d=d, q=q, t=t, c=c, r=r, ln=ln, hand=t[hs]))
    # the same arm in the side pictures: shoulder straight down to the finger tips
    def sidehand(m, v, base, flip):
        rr = []
        for y in np.arange(0.36 * H, 0.52 * H, DY):
            p = im[row(v, y)]; sk = (p[:, 0] > p[:, 2] * 1.22) & (p[:, 0] > 120) & m[row(v, y)]
            if name == 'teacher_f': sk &= p[:, 0] > p[:, 1] * 1.25
            x = np.nonzero(sk)[0]
            if len(x) > 14: rr.append((y, (np.median(x) - base) / P * (-1 if flip else 1)))
        return min(y for y, _ in rr) - 0.004, np.median([z for _, z in rr]) if rr else 0.03
    hR, hL = sidehand(ms, 1, baseR, False), sidehand(ml, 3, baseL, True)
    Zs = (ZF[sh - 25] + ZB[sh - 25]) / 2 - 0.004
    print(name, 'P %.0f crotch %.2f hem %.2f pit %.2f sh %.2f apit %.3f' % (P, ys[crotch], ys[hem], ys[pit], ys[sh], apit), 'arm', [round(q['ln'], 3) for q in arms], 'hand', [round(q['ln'] - q['hand'], 3) for q in arms], 'side', np.round(hR + hL, 3), 'tail', int((~np.isnan(tail[:, 0])).sum()))
    ok = ~np.isnan(tail[:, 0]); ti = np.nonzero(ok)[0]
    if len(ti): T0 = sm(np.interp(np.arange(K), ti, tail[ti, 0]), 0.008); T1 = sm(np.interp(np.arange(K), ti, tail[ti, 1]), 0.008); tlo, thi = ys[ti[0]], ys[ti[-1]]

    toe = 0.255 * H / 1.70; heel = np.array([lz0[ank] - 0.004] * 2); fx = [L[ank, s].mean() + (-0.008, 0.008)[s] for s in range(2)]; fw = 0.047 * H / 1.70
    baseF = sm(ZF, 0.028); faceY = step(H * 0.865, H * 0.885, ys) * (1 - step(H * 0.945, H * 0.965, ys))
    def field(x, y, z):
        I = lambda v: np.interp(y, ys, v)
        def sec(cx, a, z0, z1, n): b = np.maximum((z1 - z0) / 2, 1e-3); a = np.maximum(a, 1e-3); return (((np.abs(x - cx) / a) ** n + (np.abs(z - (z0 + z1) / 2) / b) ** n) ** (1 / n) - 1) * np.minimum(a, b)
        fy = I(faceY); front = I(ZF) * (1 - fy) + fy * (I(np.minimum(baseF, ZF + 0.004)) + np.maximum(I(ZF - baseF), -0.012) * np.exp(-(x / 0.0155) ** 2))
        n = 2.25 + 0.35 * step(0.55 * H, 0.6 * H, y) * (1 - step(0.78 * H, 0.84 * H, y))
        body = np.maximum(sec(I(CX), I(A), I(ZB), front, n), np.maximum(ys[hem] - y, y - H))
        pelvis = np.maximum(sec(I(CX) * 0.6, np.minimum(I(A), A[hem - 4]), I(lz0), I(lz1), 2.5), np.maximum(ys[crotch] - 0.01 - y, y - ys[hem] - 0.03))
        d = body; leg = pelvis
        for s in range(2):
            l0, l1 = I(L[:, s, 0]), I(L[:, s, 1]); one = np.maximum(sec((l0 + l1) / 2, (l1 - l0) / 2, I(lz0), I(lz1), 2.2), np.maximum(ys[ank] - 0.045 - y, y - ys[crotch] - 0.06))
            leg = smin(leg, one, 0.018)
            u = np.clip((z - heel[s]) / toe, 0, 1); w = fw * (0.80 + 0.32 * step(0.25, 0.7, u)) * np.sqrt(np.clip(1 - np.clip((u - 0.72) / 0.28, 0, 1) ** 2.2, 0.0, 1)) * np.sqrt(np.clip(1 - np.clip((0.12 - u) / 0.12, 0, 1) ** 2 * 0.7, 0, 1)); ht = 0.088 - 0.046 * step(0.38, 0.78, u) - 0.010 * step(0.8, 1.0, u)
            xc = fx[s] + (z - heel[s]) * (0.10 if s else -0.10); q = (((np.abs(x - xc) / np.maximum(w, 1e-3)) ** 3 + (np.maximum(y - 0.02, 0) / np.maximum(ht - 0.02, 1e-3)) ** 2.2) ** (1 / 2.4) - 1) * 0.04
            leg = smin(leg, np.maximum(q, np.maximum(-y + 0.002, np.maximum(heel[s] - z, z - heel[s] - toe))), 0.012)
        arm = np.full_like(d, 9.0); at = np.zeros_like(d)
        for q in arms:
            X, Y = x * q['s'] - q['S'][0], y - q['S'][1]; t = X * q['d'][0] + Y * q['d'][1]; u = X * q['q'][0] + Y * q['q'][1]
            c, r = np.interp(t, q['t'], q['c']), np.maximum(np.interp(t, q['t'], q['r']), 0.004); hand = step(q['hand'] - 0.004, q['hand'] + 0.012, t)
            fl = step(q['hand'], q['hand'] + 0.05, t); rz = r * (1 - hand) * 0.98 + hand * np.minimum(r * 0.80, 0.027 * (1 - fl) + 0.0165 * fl); zc = Zs + 0.012 * step(0.2, 0.5, t)
            r = r * (1 - 0.06 * hand); e = (np.sqrt(((u - c) / r) ** 2 + ((z - zc) / rz) ** 2) - 1) * np.minimum(r, rz); e = np.maximum(e, np.maximum(-t - 0.02, t - q['ln'] + 0.002)); m = e < arm; arm = np.where(m, e, arm); at = np.where(m, t, at)
        full = smin(d, arm, 0.022)
        if len(ti):
            z0, z1 = I(T0), I(T1); g = 0.047 if name == 'teacher_f' else 0.040; w = np.minimum(g, (z1 - z0) * 0.62 + 0.004); hair = np.maximum(sec(0, w, z0, z1, 2), np.maximum(tlo - y, y - thi)); full = smin(full, hair, 0.008)
        else: hair = np.full_like(full, 9.0)
        return smin(full, leg, 0.004), d, arm, at, leg, hair

    # colours, each view cut to its own box and grown past its outline
    boxes, tiles = [], []; W = int(0.98 * P) // 2 * 2; WS = int(0.40 * P) // 2 * 2; HT = int((H + 0.02) * P)
    for v, (m, c, w) in enumerate([(mf, cxF, W), (mb, cxB, W), (ms, baseR, WS), (ml, baseL, WS)]):
        vi = [0, 2, 1, 3][v]; x0 = int(c - w / 2); y0 = int(top[vi] - 0.01 * P); xx = np.clip(np.arange(x0, x0 + w), 0, im.shape[1] - 1); yy = np.clip(np.arange(y0, y0 + HT), 0, im.shape[0] - 1)
        inside = (np.arange(x0, x0 + w) >= 0) & (np.arange(x0, x0 + w) < im.shape[1]); k = m[np.ix_(yy, xx)] & inside; 
        if v < 2:                                                       # the backdrop between the legs is not cloth
            lum2 = im[np.ix_(yy, xx)]; col = lum2.max(2) - lum2.min(2); low = (np.arange(HT)[:, None] > (H - ys[crotch]) * P) & (np.arange(HT)[:, None] < (H - 0.075 * H) * P); k &= ~(low & (lum2.mean(2) > bgl - 30) & (np.abs(np.arange(w) - w / 2)[None] < 0.055 * P))
        k = nd.binary_erosion(k, iterations=4); k[-int(0.012 * P):] = False
        ix = nd.distance_transform_edt(~k, return_distances=False, return_indices=True); tiles.append(im[np.ix_(yy, xx)][ix[0], ix[1]]); boxes.append((w, x0, y0, c))
    atlas = np.concatenate(tiles, 1); AW, AH = atlas.shape[1], atlas.shape[0]; off = np.cumsum([0] + [b[0] for b in boxes])
    lods = []
    for vox in (0.0105, 0.019, 0.034):
        gx, gy, gz = np.arange(-0.50, 0.50, vox), np.arange(-0.03, H + 0.04, vox), np.arange(-0.30, 0.30, vox); X, Y, Z = np.meshgrid(gx, gy, gz, indexing='ij')
        F = field(X, Y, Z)[0]; F = np.where(np.isfinite(F), F, 1); v, f, _, _ = marching_cubes(F, 0, spacing=(vox,) * 3); v += [gx[0], gy[0], gz[0]]
        # drop crumbs
        from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
        nV = len(v); lab = connected_components(coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), (nV, nV)), directed=False)[1]; keep = lab == np.bincount(lab).argmax(); re = np.cumsum(keep) - 1; f = re[f[keep[f].all(1)]]; v = v[keep]
        x, y, z = v.T; e = 0.004; g = np.stack([field(x + e, y, z)[0] - field(x - e, y, z)[0], field(x, y + e, z)[0] - field(x, y - e, z)[0], field(x, y, z + e)[0] - field(x, y, z - e)[0]], 1); n = g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
        if np.einsum('ij,ij->i', np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), n[f[:, 0]]).mean() < 0: f = f[:, ::-1]
        _, body, arm, at, leg, hair = field(x, y, z); isarm = step(-0.012, 0.012, np.minimum(body, leg) - arm); isleg = (leg < np.minimum(body, arm)).astype(float); ishair = hair < np.minimum(body, arm)
        su, sv, sw, nx = z.copy(), y.copy(), np.zeros(len(v)), np.abs(n[:, 0])
        sw = np.where(y > H * 0.855, 1.0, 0.0); foot = y < 0.075 * H; outer = (x * np.sign(x) > np.where(x < 0, -np.interp(y, ys, L[:, 0].mean(1)), np.interp(y, ys, L[:, 1].mean(1))) - 0.01)
        handlow = min(hR[0], hL[0]); lim = handlow - 0.03; mid = lambda q: np.interp(q, ys, (lz0 + lz1) / 2); over = (isleg > 0) & outer & (y > lim); y2 = np.where(over, 2 * lim - y, y); sv = np.where(over, y2, sv); su = np.where(over, su + mid(y2) - mid(y), su); sw = np.where((isleg > 0) & outer, 1.0, sw); inner = (isleg > 0) & ~outer
        for q, h in zip(arms, (hR, hL)):                                  # right side is x < 0: view 2
            m = (np.sign(x) == q['s']) & (isarm > 0.5); T = np.clip(at / q['ln'], 0, 1); y1 = q['S'][1] + 0.01; zc = Zs + 0.012 * step(0.2, 0.5, at)
            su = np.where(m, Zs + (h[1] - Zs) * T + (z - zc) * 0.92, su); sv = np.where(m, y1 + (h[0] - y1) * T, sv); nq = n[:, 0] * q['s'] * q['q'][0] + n[:, 1] * q['q'][1]; nx = np.where(m, np.maximum(nq, 0), nx); sw = np.where(m, step(0.09, 0.19, at) * step(0.6, 0.98, isarm), sw)
        wf, wb, ws = np.maximum(n[:, 2], 0) ** 2.0, np.maximum(-n[:, 2], 0) ** 2.0, np.where(sw > 0, nx ** 2.2 * 1.35, 0) * sw
        headv = (y > H * 0.86) & ~ishair; a1 = step(0.74, 0.90, np.abs(n[:, 0])); fr = (n[:, 2] >= 0); wf, wb, ws = np.where(headv, fr * (1 - a1), wf), np.where(headv, ~fr * (1 - a1), wb), np.where(headv, a1, ws)
        if has: wb = np.where(ishair & (n[:, 2] < 0.3), wb + 0.2, wb); wf = np.where(ishair, 0, wf); ws = np.where(ishair, nx ** 2 * 1.4, ws)
        up = np.abs(n[:, 1]) > 0.93; wf = np.where(foot, wf + np.maximum(n[:, 1], 0) * 0.8, wf); wb = np.where(foot & (n[:, 2] > -0.5), 0, wb); wf = wf + 0.02 * (n[:, 2] >= 0) ; wb = wb + 0.02 * (n[:, 2] < 0)
        ws = np.where(inner & ~foot, 0, ws); tot = wf + wb + ws; wv = np.stack([wf, wb, ws], 1) / tot[:, None]
        # bones: 0 hips 1 chest 2 head, 3 4 upper arms, 5 6 lower arms, 7 8 thighs, 9 10 shins, 11 12 feet
        B = np.zeros((len(v), 13)); R = (x > 0).astype(int); r = np.arange(len(v)); neck = step(H * 0.835, H * 0.872, y); hipy = ys[crotch] + 0.05; waist = step(ys[hem] + 0.04, ys[hem] + 0.24, y)
        if name == 'girl': neck = np.where(ishair, 1, neck)
        knee = 0.275 * H; anky = 0.052 * H
        wa = isarm * step(-0.015, 0.075, at); ln = arms[0]['ln']; el = step(ln * 0.46 - 0.035, ln * 0.46 + 0.035, at)
        B[r, 3 + R] = wa * (1 - el); B[r, 5 + R] = wa * el; rest = 1 - wa
        th = step(hipy + 0.10, hipy - 0.06, y) * np.where(y > ys[crotch] - 0.02, step(0.0, 0.05, np.abs(x)), 1) * isleg; kn = step(knee + 0.05, knee - 0.05, y); an = step(anky + 0.035, anky - 0.015, y)
        B[r, 7 + R] += rest * th * (1 - kn); B[r, 9 + R] += rest * th * kn * (1 - an); B[r, 11 + R] += rest * th * an; rest = rest * (1 - th); B[:, 2] += rest * neck; rest = rest * (1 - neck); B[:, 1] += rest * waist; B[:, 0] += rest * (1 - waist)
        bi = np.argsort(-B, 1)[:, :4]; bw = np.take_along_axis(B, bi, 1); bw /= bw.sum(1, keepdims=True); bw = np.round(bw * 255); bw[:, 0] += 255 - bw.sum(1)
        q16 = lambda k: np.round(k * 16000).astype(np.int16)
        lods.append(dict(p=q16(v), n=np.round(n * 127).astype(np.int8), s=q16(np.stack([su, sv], 1)), v=np.round(wv * 255).astype(np.uint8), bi=bi.astype(np.uint8), bw=bw.astype(np.uint8), f=f.astype(np.uint16 if len(v) < 65536 else np.uint32), nv=len(v)))
    b64 = lambda k: base64.b64encode(np.ascontiguousarray(k).tobytes()).decode(); buf = io.BytesIO(); Image.fromarray(np.clip(atlas, 0, 255).astype(np.uint8)).save(buf, 'JPEG', quality=90, subsampling=0)
    if '--view' in sys.argv: Image.fromarray(atlas.astype(np.uint8)).save(f'shots/z-atlas-{name}.jpg')
    eng = arms[0]; pivots = [[0, hipy, 0], [0, ys[hem] + 0.12, 0], [0, H * 0.852, float(np.interp(H * 0.852, ys, (ZF + ZB) / 2))]]
    for k in (0.03, ln * 0.46):
        for q in arms: o = q['S'] + q['d'] * k + q['q'] * np.interp(k, q['t'], q['c']); pivots.append([float(o[0] * q['s']), float(o[1]), float(Zs)])
    lc = lambda y, s: float(np.interp(y, ys, L[:, s].mean(1))); lz = lambda y: float(np.interp(y, ys, (lz0 + lz1) / 2))
    for y in (hipy, knee, anky): pivots += [[lc(y, s), float(y), lz(y)] for s in range(2)]
    print('   ', [(l['nv'], len(l['f'])) for l in lods], 'atlas', AW, AH, len(buf.getvalue()) // 1024, 'KB', 'swing', [round(float(np.degrees(np.arctan2(q['d'][0], -q['d'][1]))), 1) for q in arms])
    return dict(name=name, H=H, img=base64.b64encode(buf.getvalue()).decode(), size=[AW, AH], P=float(P), off=[int(o) for o in off[:4]], cx=[float(b[3] - b[1]) for b in boxes], top=float(H * P + 0.01 * P),
        pivots=pivots, swing=[float(np.arctan2(q['d'][0], -q['d'][1])) for q in arms], ln=float(ln), lods=[dict(nv=l['nv'], wide=int(l['f'].dtype == np.uint32), **{k: b64(l[k]) for k in ('p', 'n', 's', 'v', 'bi', 'bw', 'f')}) for l in lods])

if __name__ == '__main__':
    out = [person(n) for n in NAMES if len(sys.argv) < 2 or sys.argv[1] in ('--view', n)]
    s = 'window.__PEOPLE=' + json.dumps(out, separators=(',', ':')) + ';'; open('public/people.js', 'w', encoding='utf8').write(s); print(len(s) // 1024, 'KB')
