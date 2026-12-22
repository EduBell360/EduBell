import { createHash } from "node:crypto";

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/// 3-word shingles — short enough that a one-page circular still yields
/// several, long enough to resist matching on common single words.
function shingles(normalized: string): string[] {
  const words = normalized.split(" ").filter(Boolean);
  if (words.length < 3) return words.length > 0 ? [words.join(" ")] : [];
  const result: string[] = [];
  for (let i = 0; i <= words.length - 3; i += 1) {
    result.push(words.slice(i, i + 3).join(" "));
  }
  return result;
}

function hash64(input: string): bigint {
  const digest = createHash("sha256").update(input).digest();
  let value = 0n;
  for (let i = 0; i < 8; i += 1) {
    value = (value << 8n) | BigInt(digest[i]);
  }
  return value;
}

/// Brief §8 L3: "Same circular as PDF vs screenshot vs photo" — a 64-bit
/// SimHash over the normalized transcript (weighted by shingle frequency),
/// hand-rolled on Node's built-in crypto hashing rather than a dedicated
/// SimHash package, same "small enough to own" judgment as perceptual-hash.ts.
/// Computed over `transcript` (brief §8: "Only for text-layer PDFs; after
/// extraction for images" — this repo computes it uniformly post-extraction,
/// since the transcript is the one place normalized text exists for both
/// paths; see canonical-reuse.service.ts's doc comment for why this doesn't
/// weaken the brief's pre-Claude skip-the-call intent for images).
export function textFingerprint(transcript: string): string {
  const tokens = shingles(normalize(transcript));
  const weights = new Map<string, number>();
  for (const token of tokens) {
    weights.set(token, (weights.get(token) ?? 0) + 1);
  }

  const vector = new Array<number>(64).fill(0);
  for (const [token, weight] of weights) {
    const hash = hash64(token);
    for (let bit = 0; bit < 64; bit += 1) {
      const bitSet = (hash >> BigInt(bit)) & 1n;
      vector[bit] += bitSet === 1n ? weight : -weight;
    }
  }

  let fingerprint = 0n;
  for (let bit = 0; bit < 64; bit += 1) {
    if (vector[bit] > 0) fingerprint |= 1n << BigInt(bit);
  }
  return fingerprint.toString(16).padStart(16, "0");
}
