/* The traced light travels as small as it goes without losing a bit: every value is guessed from its neighbours and from the colour
   channel before, and only the miss is stored (rANS, 12-bit tables, coders taking turns). Written by scripts/pack_fast.py. */

/** undoes the packing; stands alone, so that its text can run in a worker */
function undo(buf: ArrayBuffer): Uint8Array {
  const len = new Uint32Array(buf, 0, 1)[0], H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))), { nx, ny, nz, M, lanes, step, ref, w: W, cuts } = H, chs = step.length, K = cuts.length + 1;
  const T = chs * K * M, freq = new Uint16Array(buf.slice(4 + len, 4 + len + T * 2)), at0 = 4 + len + T * 2, state = new Uint32Array(buf.slice(at0, at0 + lanes * 4)), words = new Uint16Array(buf, at0 + lanes * 4);
  const lut = new Uint8Array(24 * M); for (let s = 0, k = 0; s < lut.length; s++) { while (k < cuts.length && s >= cuts[k]) k++; lut[s] = k; }
  const cum = new Uint16Array(K * M), sym = new Uint8Array(K * 4096), sx = nx + 1, sy = sx * (ny + 1); let cur = new Uint8Array(sy * (nz + 1)), old = new Uint8Array(sy * (nz + 1)), word = 0, lane = 0, o = 0;
  const out = new Uint8Array(chs * nx * ny * nz), half = 2048;
  for (let c = 0; c < chs; c++) {
    const F = freq.subarray(c * K * M, (c + 1) * K * M), m = W[c] as number[], q = step[c], two = ref[c] > 0, [a0, a1, a2, a3, a4, a5, a6] = m, b = m.slice(7), [b0, b1, b2, b3, b4, b5, b6, b7] = b, last = m[m.length - 1];
    for (let k = 0; k < K; k++) for (let s = 0, u = 0; s < M; s++) { const f = F[k * M + s]; cum[k * M + s] = u; if (f) sym.fill(s, k * 4096 + u, k * 4096 + u + f); u += f; }
    [cur, old] = [old, cur]; // the borders stay 0 in both
    for (let z = 1; z <= nz; z++) for (let y = 1; y <= ny; y++) for (let x = 1, i = z * sy + y * sx + 1; x <= nx; x++, i++) {
      const X = cur[i - 1], Y = cur[i - sx], Z = cur[i - sy], XY = cur[i - 1 - sx], XZ = cur[i - 1 - sy], YZ = cur[i - sx - sy], A = cur[i - 1 - sx - sy];
      let p = a0 * X + a1 * Y + a2 * Z + a3 * XY + a4 * XZ + a5 * YZ + a6 * A + last + half, s = 3 * (Math.abs(X - XZ) + Math.abs(Z - XZ) + Math.abs(Y - XY) + Math.abs(X - XY));
      if (two) { const r = old[i], P = old[i - 1], Q = old[i - sx], R = old[i - sy]; p += b0 * r + b1 * P + b2 * Q + b3 * R + b4 * old[i - 1 - sx] + b5 * old[i - 1 - sy] + b6 * old[i - sx - sy] + b7 * old[i - 1 - sx - sy]; s += 4 * Math.abs(3 * r - P - Q - R); }
      p >>= 12; if (p < 0) p = 0; else if (p >= M) p = M - 1;
      const k = lut[s], st = state[lane], low = st & 4095, v = sym[k * 4096 + low], j = k * M + v; let n = F[j] * (st >>> 12) + low - cum[j]; if (n < 65536) n = n * 65536 + words[word++]; state[lane] = n; if (++lane === lanes) lane = 0;
      const t = (p + (v & 1 ? -(v + 1 >> 1) : v >> 1)) & (M - 1); cur[i] = t; out[o++] = t * q;
    }
  }
  return out;
}

const bytes = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
/** the values channel by channel, each along x, then y, then z. Worked out beside the page where the browser allows it. */
export async function volumes(parts: string[]): Promise<Uint8Array> {
  const buf = await new Response(new Blob([bytes(parts.join(''))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  let url = '', w: Worker | null = null;
  try {
    url = URL.createObjectURL(new Blob([`const undo=${undo.toString()};onmessage=e=>{const r=undo(e.data);postMessage(r,[r.buffer])}`], { type: 'text/javascript' })); w = new Worker(url);
    return await new Promise<Uint8Array>((ok, no) => { w!.onmessage = e => ok(e.data); w!.onerror = e => { e.preventDefault(); no(new Error(e.message)); }; w!.postMessage(buf); });
  } catch { return undo(buf); } finally { w?.terminate(); if (url) URL.revokeObjectURL(url); }
}
