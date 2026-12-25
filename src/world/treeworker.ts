import { grow, willow, type Grown } from './treeshapes';
import { rowAt } from '../core/random';
import type { BufferAttribute, BufferGeometry } from 'three';

/* Runs beside the page: grows the trees asked for, one after the other, and hands over their bare numbers. See beside() in trees.ts. */

export type Bare = { key: string; /** where the row of random numbers stands afterwards */ row: number; geos: { index: [ArrayLike<number>, number]; at: Record<string, [ArrayLike<number>, number]> }[]; wood: number[]; leaf: number[]; yard?: [number, number] };

onmessage = (e: MessageEvent<[string, number][]>) => {
  for (const [sp, v] of e.data) {
    const g: Grown = sp === 'willow' ? willow(v) : grow(sp as Parameters<typeof grow>[0], v), row = rowAt(), all: BufferGeometry[] = [], bufs: ArrayBuffer[] = [];
    const no = (x: BufferGeometry) => { let i = all.indexOf(x); if (i < 0) i = all.push(x) - 1; return i; }; // one shape may serve several distances
    const bare = (a: BufferAttribute): [ArrayLike<number>, number] => { bufs.push(a.array.buffer as ArrayBuffer); return [a.array, a.itemSize]; };
    const out: Omit<Bare, 'geos'> = { key: sp + v, row, wood: g.wood.map(no), leaf: g.leaf.map(no), yard: g.yard && [no(g.yard[0]), no(g.yard[1])] };
    const geos = all.map(x => ({ index: bare(x.index!), at: Object.fromEntries(Object.entries(x.attributes).map(([k, a]) => [k, bare(a as BufferAttribute)])) }));
    (postMessage as (m: unknown, t: ArrayBuffer[]) => void)({ ...out, geos } satisfies Bare, bufs);
  }
};
