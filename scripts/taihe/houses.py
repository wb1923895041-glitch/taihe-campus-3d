"""The buildings of the whole square in tiles of 5.1 km, each a turned box: place, half sizes, way it faces, storeys, kind of roof. The outlines are real
   (see THIRD_PARTY.md); the source knows neither heights nor looks: storeys are worked out from the outline, from how far the next house to the south
   stands (houses here keep about 1.2 times their height of sun between them) and from how densely the place is built.
   usage: python3 houses.py <folder with full_building.parquet> ../../public/taihe"""
import sys, os, gzip, struct, glob
import numpy as np, shapely, pyarrow.parquet as pq
from multiprocessing import Pool
from place import P, SPAN
src, out = sys.argv[1:3]; H = SPAN / 2; TILE = 5100; N = SPAN // TILE; CELL = 62.5; M = 2048; PX = SPAN / M
def boxes(wkb):
    """centre, half sizes, angle of the box round each outline; one that fills its box badly is cut in two across its length, and again"""
    g = P(shapely.from_wkb(wkb)); g = g[(shapely.area(g) > 14)]; ok = []
    for deep in range(4):
        if not len(g): break
        e = shapely.get_coordinates(shapely.oriented_envelope(g)).reshape(-1, 5, 2); u, v = e[:, 1] - e[:, 0], e[:, 2] - e[:, 1]
        a, b = np.hypot(*u.T), np.hypot(*v.T); long = np.where((a >= b)[:, None], u, v); w, d = np.maximum(a, b), np.minimum(a, b); c = (e[:, 0] + e[:, 2]) / 2; area = shapely.area(g)
        cut = (area / np.maximum(w * d, 1e-3) < 0.76) & (area > 220) & (deep < 3) | (w > 125)
        k = ~cut; ok.append(np.c_[c[k], w[k] / 2, d[k] / 2, np.arctan2(long[k, 1], long[k, 0])])
        if not cut.any(): break
        o = []
        for q, m, l, ww in zip(g[cut], c[cut], long[cut] / w[cut][:, None], w[cut]):
            n = np.array([-l[1], l[0]])
            for s in (-1, 1): o.append(shapely.intersection(q, shapely.polygons([m + l * s * 0 - n * 300, m + n * 300, m + n * 300 + l * s * 300, m - n * 300 + l * s * 300])))
        o = np.array(o, dtype=object); o = shapely.get_parts(o[~shapely.is_empty(o)]); g = o[(shapely.get_type_id(o) == 3) & (shapely.area(o) > 14)]
    return np.concatenate(ok) if ok else np.zeros((0, 5))
if __name__ == '__main__':
    import scipy.ndimage as nd
    w = pq.read_table(f'{src}/full_building.parquet', columns=['geometry'])['geometry'].to_numpy(zero_copy_only=False)
    with Pool(4) as p: B = np.concatenate(p.map(boxes, np.array_split(w, 64), chunksize=1))
    B = B[(np.abs(B[:, 0]) < H - 1) & (np.abs(B[:, 1]) < H - 1) & (B[:, 2] < 63.5)]; x, z, a, b, t = B.T; area = 4 * a * b; print(len(w), '->', len(B))
    lie = lambda s, k: np.clip(((s + H) / k).astype(int), 0, int(SPAN // k) - 1)
    full = np.zeros((M, M)); np.add.at(full, (lie(z, PX), lie(x, PX)), area); full /= PX * PX # share of the ground that is built on
    wide = nd.uniform_filter(full, 21, mode='constant'); big = wide[lie(z, PX), lie(x, PX)] # within 650 m: a village drowns in its fields, a town does not
    here = nd.gaussian_filter(full, 1.0, mode='constant')[lie(z, PX), lie(x, PX)]
    town = np.clip((big - 0.14) / 0.10, 0, 1); rnd = np.random.default_rng(7).random((3, len(B)))
    # how far it is to the next house of some size on the sunny side (south of it), 75 m at most
    large = (area > 160) & (town > 0); I = np.flatnonzero(large); tree = shapely.STRtree(shapely.buffer(shapely.points(x[I], z[I]), 0.1)); free = np.full(len(B), 30.0)
    nx, nz = -np.sin(t[I]), np.cos(t[I]); s = np.where(nz >= 0, 1, -1); nx, nz = nx * s, nz * s; dx, dz = np.cos(t[I]), np.sin(t[I])
    probe = shapely.linestrings(np.stack([np.c_[x[I] + nx * (b[I] + 3), z[I] + nz * (b[I] + 3)], np.c_[x[I] + nx * (b[I] + 75), z[I] + nz * (b[I] + 75)]], 1))
    i, j = tree.query(probe, predicate='dwithin', distance=45.0); rel = np.c_[x[I][j] - x[I][i], z[I][j] - z[I][i]]
    down = rel[:, 0] * nx[i] + rel[:, 1] * nz[i] - b[I][i] - b[I][j]; side = np.abs(rel[:, 0] * dx[i] + rel[:, 1] * dz[i]); k = (i != j) & (down > 1) & (side < (a[I][i] + a[I][j]) * 0.8)
    g = np.full(len(I), 75.0); np.minimum.at(g, i[k], down[k]); free[I] = g
    w_, d_ = 2 * a, 2 * b; floors = np.ones(len(B)); roof = np.zeros(len(B), int) # 0 grey tiles, 1 red tiles, 2 flat, 3 blue sheet
    small = area < 220; tall = rnd[0] > np.where(town > 0.5, 0.35, 0.55); floors[small] = np.where(tall & (area > 55), 2, 1)[small]; up = small & (town > 0.6) & (area > 80) & (rnd[1] < 0.35); floors[up] = 3 + (rnd[2][up] * 2).astype(int)
    u = rnd[1]; roof = np.where(floors > 1, np.where(u < 0.45, 2, np.where(u < 0.8, 1, 0)), np.where(u < 0.45, 0, np.where(u < 0.88, 1, 3))); roof[floors > 2] = 2
    slab = ~small & (d_ > 8) & (d_ < 19) & (w_ > 15) & (town > 0.25); f = np.floor(free / 1.22 / 3); f = np.where(d_ < 12.5, np.minimum(f, 6), np.minimum(f, np.where(w_ < 62, 30, 11))); f = np.where((f > 6) & (f < 11), np.where(rnd[2] < 0.5, 6, 11), f); f = np.where(f > 11, np.clip(f, 15, 30), f) # six without a lift, eleven or eighteen with one
    floors[slab] = np.maximum(f, 2)[slab]; roof[slab] = 2
    hall = ~small & ~slab & ((d_ >= 19) | (area > 1100) & (d_ > 14)); floors[hall] = np.where(town[hall] > 0.7, np.where(area[hall] > 1500, 3, 4), 2); roof[hall] = np.where((town[hall] > 0.8) & (rnd[1][hall] < 0.6), 2, 3); works = hall & (roof == 3)
    rest = ~small & ~slab & ~hall; floors[rest] = np.where(town[rest] > 0.5, 2 + (rnd[0][rest] * 4).astype(int), 1 + (rnd[0][rest] > 0.5)); roof[rest] = np.where(floors[rest] > 2, 2, roof[rest])
    print('storeys', np.unique(floors, return_counts=True), 'works', works.sum()); c = (np.abs(x) < 6000) & (np.abs(z) < 6000); print('near', c.sum(), np.unique(floors[c], return_counts=True))
    order = lambda u, v: sum(((u >> i & 1) << 2 * i | (v >> i & 1) << 2 * i + 1) for i in range(8))
    ti, tj = lie(x, TILE), lie(z, TILE); lx, lz = x + H - ti * TILE, z + H - tj * TILE; cell = (np.minimum(lz // 510, 9) * 10 + np.minimum(lx // 510, 9)).astype(int); key = tj * N + ti
    ix = np.lexsort((order((lx % 510 / 2).astype(int), (lz % 510 / 2).astype(int)), cell, key)); cuts = np.searchsorted(key[ix], np.arange(N * N + 1)); blob, where = [], [0]
    os.makedirs(f'{out}/t', exist_ok=True); total = 0
    for k in range(N * N):
        q = ix[cuts[k]:cuts[k + 1]]; n = len(q); cnt = np.bincount(cell[q], minlength=100).astype('<u2')
        ox, oz = cell[q] % 10 * 510, cell[q] // 10 * 510; qx, qz = np.clip(np.round((lx[q] - ox) / 0.25), 0, 2040).astype(int), np.clip(np.round((lz[q] - oz) / 0.25), 0, 2040).astype(int)
        cols = [(qx & 255), (qx >> 8 | qz >> 8 << 4), (qz & 255), np.clip(np.round(a[q] * 4), 6, 255), np.clip(np.round(b[q] * 4), 6, 255), np.round((t[q] % np.pi) / np.pi * 256).astype(int) & 255, (np.minimum(floors[q], 31).astype(int) | roof[q] << 5 | works[q].astype(int) << 7)]
        raw = cnt.tobytes() + b''.join(np.asarray(c).astype(np.uint8).tobytes() for c in cols); y = gzip.compress(raw, 9, mtime=0); total += len(y); open(f'{out}/t/{k}.bin', 'wb').write(y)
    print('tiles', N * N, 'bytes', total)
    from PIL import Image
    v = np.clip(np.sqrt(nd.gaussian_filter(full, 0.6, mode='constant') / 0.6), 0, 1); v *= 255; Image.fromarray(v.astype(np.uint8)).save(f'{out}/built.webp', quality=45, method=6); print('built.webp', os.path.getsize(f'{out}/built.webp'))
