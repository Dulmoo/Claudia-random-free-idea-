// Deterministic PRNG (mulberry32). Same seed -> same sequence, everywhere.

export function createRng(seed = 1) {
  let s = (Math.floor(seed) >>> 0) || 0x9e3779b9;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + (b - a) * next(),
    int: (a, b) => Math.floor(a + (b - a + 1) * next()),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    sign: () => (next() < 0.5 ? -1 : 1),
    gauss: () => {
      let u = 0;
      for (let i = 0; i < 6; i++) u += next();
      return (u - 3) / 0.7071;
    },
    get state() {
      return s;
    },
    set state(v) {
      s = v >>> 0;
    },
  };
}
