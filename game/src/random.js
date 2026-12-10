// A small seeded random number generator (mulberry32): the same seed gives the same pass,
// the same quest and the same clue, which is what makes the screenshot scenes repeatable
// and what makes two runs of one seed play the same way.
export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An integer in [0, n) from the seeded generator. */
export function pickInt(random, n) {
  return Math.floor(random() * n);
}

/** One element of `list`, from the seeded generator. */
export function pickOne(random, list) {
  return list[pickInt(random, list.length)];
}

/** A shuffled copy of `list`, from the seeded generator. */
export function shuffled(random, list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = pickInt(random, i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}
