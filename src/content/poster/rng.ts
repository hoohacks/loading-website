/** A small seeded generator, so the poster art and paste patches come out the same on every visit. */
export function rng(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
