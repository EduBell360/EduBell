/// Hand-rolled magic-byte/signature detection (spec §19) for exactly the
/// formats this app supports — deliberately not a third-party sniffing
/// library: the full-featured ones either detect hundreds of formats we'll
/// never accept (unnecessary attack surface for a security-sensitive check)
/// or are ESM-only in a way that doesn't interoperate cleanly with this
/// project's CommonJS build/test toolchain. A fixed, small allowlist of
/// signatures is easier to audit than either.
export interface DetectedFileType {
  mime: string;
}

const PDF_SIGNATURE = Buffer.from("%PDF-", "ascii");
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const RIFF_SIGNATURE = Buffer.from("RIFF", "ascii");
const WEBP_SIGNATURE = Buffer.from("WEBP", "ascii");
const FTYP_MARKER = Buffer.from("ftyp", "ascii");

// ISO base media "brand" codes that identify HEIC vs. the broader HEIF
// family — not an exhaustive registry, just the brands real phone camera
// apps (iOS, recent Android) actually emit.
const HEIC_BRANDS = new Set(["heic", "heix", "heim", "heis"]);
const HEIF_BRANDS = new Set(["mif1", "msf1", "hevc", "hevx", "hevm", "hevs"]);

export function detectFileType(buffer: Buffer): DetectedFileType | null {
  if (buffer.length >= PDF_SIGNATURE.length && buffer.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)) {
    return { mime: "application/pdf" };
  }
  if (buffer.length >= PNG_SIGNATURE.length && buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return { mime: "image/png" };
  }
  if (buffer.length >= JPEG_SIGNATURE.length && buffer.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE)) {
    return { mime: "image/jpeg" };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).equals(RIFF_SIGNATURE) &&
    buffer.subarray(8, 12).equals(WEBP_SIGNATURE)
  ) {
    return { mime: "image/webp" };
  }
  if (buffer.length >= 12 && buffer.subarray(4, 8).equals(FTYP_MARKER)) {
    const brand = buffer.subarray(8, 12).toString("ascii").trim().toLowerCase();
    if (HEIC_BRANDS.has(brand)) return { mime: "image/heic" };
    if (HEIF_BRANDS.has(brand)) return { mime: "image/heif" };
  }
  return null;
}
