"""Roads, railways, waters, names and the county's outline for src/world/taihe.ts, out of Overture Maps (see THIRD_PARTY.md).
   usage: python3 lines.py <folder with the .parquet files written by fetch.py> ../../public/taihe"""
import sys, json, gzip, math, hashlib
import numpy as np, shapely, pyarrow.parquet as pq
from place import P, SPAN
src, out = sys.argv[1:3]; H = SPAN / 2; square = shapely.box(-H, -H, H, H)
CLS = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'unclassified': 5, 'residential': 5, 'living_street': 5, 'unknown': 5, 'service': 6, 'track': 7, 'path': 8, 'footway': 8, 'cycleway': 8, 'pedestrian': 8}
RAIL, FAST, RIVER, STREAM, DITCH = 9, 10, 11, 12, 13
groups = {}
def add(c, bridge, g):
    groups.setdefault((c, bridge), []).append(g)
def parts(g, flags, key):
    """cuts a line where a bridge begins and ends"""
    cuts = sorted((f['between'] or [0, 1]) for f in (flags or []) if key in f['values']); at = 0.0; res = []
    for a, b in cuts:
        if a > at: res.append((False, shapely.ops.substring(g, at, a, normalized=True)))
        res.append((True, shapely.ops.substring(g, a, b, normalized=True))); at = b
    if at < 1: res.append((False, shapely.ops.substring(g, at, 1, normalized=True)))
    return res
import shapely.ops
for r in pq.read_table(f'{src}/full_segment.parquet', columns=['subtype', 'class', 'names', 'geometry', 'road_flags', 'rail_flags', 'speed_limits']).to_pylist():
    g = P(shapely.from_wkb(r['geometry']))
    if not g.intersects(square): continue
    n = (r['names'] or {}).get('primary') or ''
    if r['subtype'] == 'rail':
        fast = any(k in n for k in ('高铁', '高速', '客运', '郑阜', '商合杭', '京港'))
        if any('is_tunnel' in f['values'] for f in (r['rail_flags'] or []) if f['between'] is None): continue
        add(FAST if fast else RAIL, False, g); continue
    c = CLS.get(r['class'])
    if c is None or r['subtype'] != 'road': continue
    for b, q in parts(g, r['road_flags'], 'is_bridge') if c < 6 else [(False, g)]: add(c, b, q)
if (FAST, False) in groups: # two tracks a few metres apart are one viaduct
    kept = None
    for g in sorted(groups[(FAST, False)], key=lambda g: -g.length):
        g = g if kept is None else shapely.difference(g, shapely.buffer(kept, 14)); kept = g if kept is None else shapely.union(kept, g)
    groups[(FAST, False)] = [x for x in kept.geoms if x.length > 400]
named = {}
for r in pq.read_table(f'{src}/full_segment.parquet', columns=['names', 'geometry']).to_pylist():
    n = (r['names'] or {}).get('primary')
    if n in ('国泰路', '椿樱大道'): named.setdefault(n, []).append(P(shapely.from_wkb(r['geometry'])))
for a, n, far in [((-201, -1250), '国泰路', (-160, -1330)), ((-201, 1150), '国泰路', (-330, 1230)), ((-1380, -30), '椿樱大道', (-1420, -43))]: # from the made-up ring road of the game (roadplan.ts) on to the real streets
    m = shapely.union_all(named[n]); q = m.interpolate(m.project(shapely.Point(far))) if m.geom_type == 'LineString' else shapely.ops.nearest_points(m, shapely.Point(far))[0]
    add(4, False, shapely.LineString([a, (q.x, q.y)])); print('link', a, (round(q.x), round(q.y)))
polys = []
for r in pq.read_table(f'{src}/full_water.parquet', columns=['subtype', 'class', 'names', 'geometry']).to_pylist():
    g = P(shapely.from_wkb(r['geometry']))
    if not g.intersects(square): continue
    if 'Line' in g.geom_type: add(RIVER if r['class'] == 'river' else STREAM if r['class'] in ('canal', 'stream') else DITCH, False, g)
    elif 'Polygon' in g.geom_type: polys.append(shapely.make_valid(g))
water = shapely.intersection(shapely.union_all(polys), square)
cls, count, start, delta = [], [], [], []
U = 0.5 # metres
def emit(c, g):
    a = np.round(shapely.get_coordinates(g) / U).astype(np.int64); keep = np.r_[True, np.any(np.diff(a, axis=0) != 0, axis=1)]; a = a[keep]
    if len(a) < 2: return
    fine = [a[0]] # no step longer than an Int16 holds
    for p in a[1:]:
        k = int(np.ceil(np.abs(p - fine[-1]).max() / 32000)); o = fine[-1]
        fine += [np.round(o + (p - o) * i / k).astype(np.int64) for i in range(1, k + 1)]
    a = np.array(fine); cls.append(c); count.append(len(a)); start.append(a[0]); delta.append(np.diff(a, axis=0))
for (c, b), gs in sorted(groups.items()):
    m = shapely.line_merge(shapely.multilinestrings([x for g in gs for x in getattr(g, 'geoms', [g]) if x.length > 0]))
    if c >= RIVER: m = shapely.difference(m, shapely.buffer(water, -1)) if c == RIVER else m # a river with banks of its own is drawn from them
    m = shapely.simplify(shapely.intersection(m, square), 0.8 if c < 5 or c in (RAIL, FAST) else 2.0)
    n0 = len(cls)
    for x in getattr(m, 'geoms', [m]):
        if x.geom_type == 'LineString' and x.length > (8 if c < 9 else 20): emit(c + (16 if b else 0), x)
    print(c, b, len(cls) - n0, 'lines', round(m.length / 1000), 'km')
ring, rcount = [], [] # rings: points, how many; the first of each water is its shore (hole flag in the sign)
w = shapely.simplify(water, 2.0)
for p in w.geoms:
    if p.geom_type != 'Polygon' or p.area < 250: continue
    for i, r in enumerate([p.exterior, *p.interiors]):
        a = np.round(shapely.get_coordinates(r)[:-1] / U).astype(np.int64)
        if len(a) >= 3: rcount.append(-len(a) if i else len(a)); ring.append(a)
names = []
for r in pq.read_table(f'{src}/full_division.parquet').to_pylist():
    n, c = (r['names'] or {}).get('primary'), r['class']
    if not n or r['subtype'] != 'locality' or c not in ('city', 'town', 'village', 'hamlet'): continue
    x, z = shapely.get_coordinates(P(shapely.from_wkb(r['geometry'])))[0]
    if abs(x) < H and abs(z) < H: names.append([n, round(x), round(z), ('city', 'town', 'village', 'hamlet').index(c)])
areas = pq.read_table(f'{src}/full_division_area.parquet').to_pylist()
def area(pred): return [(r['names']['primary'], P(shapely.from_wkb(r['geometry']))) for r in areas if pred(r)]
county = area(lambda r: r['names'] and r['names']['primary'] == '太和县' and r['subtype'] == 'localadmin')[0][1]
def line(g, t): return [[round(v) for v in q] for q in shapely.get_coordinates(shapely.simplify(max(getattr(g, 'geoms', [g]), key=lambda p: p.area), t).exterior)]
towns = []
for n, g in area(lambda r: r['names'] and r['subtype'] == 'locality' and r['names']['primary'][-1] in '镇乡'):
    if shapely.intersection(g, county).area > g.area * 0.5: towns.append([n, line(g, 60)])
head = json.dumps({'names': names, 'county': line(county, 25), 'towns': towns, 'lines': len(cls), 'steps': int(sum(len(d) for d in delta)), 'rings': len(rcount), 'shore': int(sum(len(r) for r in ring))}, ensure_ascii=False, separators=(',', ':')).encode()
pad = lambda b: b + b'\0' * (-len(b) % 4)
raw = b''.join(pad(x) for x in [np.uint32(len(head)).tobytes(), head, np.array(start, np.int32).tobytes(), np.array([a[0] for a in ring], np.int32).tobytes(), np.array(rcount, np.int32).tobytes(), np.array(count, np.uint16).tobytes(), np.concatenate(delta).astype(np.int16).tobytes(), np.concatenate([np.diff(a, axis=0) for a in ring]).astype(np.int16).tobytes(), np.array(cls, np.uint8).tobytes()])
z = gzip.compress(raw, 9, mtime=0); open(f'{out}/map.bin', 'wb').write(z)
print('names', len(names), 'towns', [t[0] for t in towns], 'county', county.bounds, 'rings', len(rcount), 'raw', len(raw), 'gz', len(z))
