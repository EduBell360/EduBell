/// Shared Hamming-distance helper for brief §8's L2 (perceptual hash) and L3
/// (text fingerprint SimHash) near-duplicate checks — both fingerprints are
/// fixed-width hex strings, so the comparison logic is identical regardless
/// of which produced them.
export function hammingDistanceHex(a: string, b: string): number {
  let distance = Math.abs(a.length - b.length) * 4;
  const shorter = Math.min(a.length, b.length);
  for (let i = 0; i < shorter; i += 1) {
    const xor = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    distance += popcount4(xor);
  }
  return distance;
}

function popcount4(nibble: number): number {
  let count = 0;
  let n = nibble;
  while (n > 0) {
    count += n & 1;
    n >>= 1;
  }
  return count;
}
