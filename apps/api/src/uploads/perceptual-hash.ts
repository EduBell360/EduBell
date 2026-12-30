import sharp from "sharp";

/// Brief §8 L2: "Same image recompressed or resaved" — a 64-bit difference
/// hash (dHash), the standard "resize to a tiny grayscale thumbnail, compare
/// each pixel to its right neighbour" perceptual hash, hand-rolled on top of
/// `sharp` (already the brief's own §13 choice for Node-side image work)
/// rather than a dedicated perceptual-hashing package — the algorithm is a
/// few lines and this keeps the dependency surface the same shape as
/// magic-byte-detector.ts's own hand-rolled precedent. Deliberately scoped
/// to image bytes only (JPEG/PNG/WebP) — a PDF page would need rasterizing
/// first, which this pipeline doesn't do (brief §5 stage 4 sends PDF bytes
/// to Claude directly); PDF dedup relies on L1 (exact hash) and L3 (text
/// fingerprint) instead, per that same stage's own "no usable text layer ->
/// image path" split.
export async function perceptualHash(imageBuffer: Buffer): Promise<string> {
  const { data } = await sharp(imageBuffer)
    .resize(9, 8, { fit: "fill" })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let bits = "";
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const left = data[row * 9 + col];
      const right = data[row * 9 + col + 1];
      bits += left < right ? "1" : "0";
    }
  }

  let hex = "";
  for (let i = 0; i < bits.length; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}
