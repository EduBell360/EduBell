import { detectFileType } from "./magic-byte-detector";

function heicLikeBuffer(brand: string): Buffer {
  const buf = Buffer.alloc(16);
  buf.write("ftyp", 4, "ascii");
  buf.write(brand, 8, "ascii");
  return buf;
}

describe("detectFileType", () => {
  it("detects a PDF from its %PDF- signature", () => {
    expect(detectFileType(Buffer.from("%PDF-1.4\n..."))).toEqual({ mime: "application/pdf" });
  });

  it("detects a PNG from its 8-byte signature", () => {
    expect(detectFileType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]))).toEqual({
      mime: "image/png",
    });
  });

  it("detects a JPEG from its 3-byte signature", () => {
    expect(detectFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toEqual({ mime: "image/jpeg" });
  });

  it("detects WebP (RIFF....WEBP)", () => {
    const buf = Buffer.alloc(16);
    buf.write("RIFF", 0, "ascii");
    buf.write("WEBP", 8, "ascii");
    expect(detectFileType(buf)).toEqual({ mime: "image/webp" });
  });

  it("detects HEIC via its ftyp brand", () => {
    expect(detectFileType(heicLikeBuffer("heic"))).toEqual({ mime: "image/heic" });
  });

  it("detects HEIF (mif1 brand) distinctly from HEIC", () => {
    expect(detectFileType(heicLikeBuffer("mif1"))).toEqual({ mime: "image/heif" });
  });

  it("returns null for plain text", () => {
    expect(detectFileType(Buffer.from("just some plain text"))).toBeNull();
  });

  it("returns null for an empty buffer", () => {
    expect(detectFileType(Buffer.alloc(0))).toBeNull();
  });

  it("returns null for a Windows PE executable header (MZ)", () => {
    expect(detectFileType(Buffer.concat([Buffer.from([0x4d, 0x5a]), Buffer.alloc(32)]))).toBeNull();
  });
});
