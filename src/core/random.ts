/* Random numbers that come out the same every time. */
let rngState = 1234567;
export function seed(s: number) { rngState = s >>> 0 || 1; }
export function rand() {
  rngState ^= rngState << 13; rngState >>>= 0;
  rngState ^= rngState >> 17;
  rngState ^= rngState << 5; rngState >>>= 0;
  return rngState / 4294967296;
}
export const rr = (a: number, b: number) => a + (b - a) * rand();
/** where the row of numbers stands, to go on from there after somebody else has drawn from it */
export const rowAt = () => rngState;
export const goOn = (at: number) => { rngState = at; };
