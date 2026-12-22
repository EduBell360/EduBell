function titleWords(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter(Boolean),
  );
}

/// Brief §8 "Event-level deduplication": "match items on child, date and
/// title similarity" — a plain Jaccard word-overlap score (no NLP
/// dependency, same hand-rolled judgment as perceptual-hash.ts/simhash.ts),
/// deliberately simple since the brief gives no algorithm and only asks that
/// a possible duplicate be flagged for the parent to confirm, never merged
/// silently — a conservative, low-precision similarity measure costs
/// nothing here because a false positive is just an extra "possible
/// duplicate?" prompt, not a silent data loss.
export function titleSimilarity(a: string, b: string): number {
  const wordsA = titleWords(a);
  const wordsB = titleWords(b);
  if (wordsA.size === 0 || wordsB.size === 0) return 0;
  let intersection = 0;
  for (const word of wordsA) {
    if (wordsB.has(word)) intersection += 1;
  }
  const union = wordsA.size + wordsB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}
