import { BadRequestException } from "@nestjs/common";
import { PDFDocument } from "pdf-lib";
import { fakeAppConfigService } from "../config/test-config.helper";
import { DocumentValidationService } from "./document-validation.service";

// A real, valid 1x1 transparent PNG (well-known minimal fixture) — lets the
// magic-byte + dimension checks both exercise real parsing logic rather
// than a mocked "looks like a PNG" stand-in.
const MINIMAL_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

function buildService(overrides: Record<string, unknown> = {}) {
  const config = fakeAppConfigService({
    UPLOAD_MAX_FILE_SIZE_BYTES: 15_728_640,
    UPLOAD_MAX_PDF_PAGES: 30,
    UPLOAD_MAX_IMAGE_DIMENSION_PX: 8000,
    UPLOAD_ALLOWED_MIME_TYPES: "application/pdf,image/jpeg,image/png,image/heic,image/heif,image/webp",
    ...overrides,
  } as never);
  return new DocumentValidationService(config);
}

async function buildPdf(pageCount: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    doc.addPage();
  }
  return Buffer.from(await doc.save());
}

describe("DocumentValidationService", () => {
  it("accepts a genuinely valid PDF and returns its real page count", async () => {
    const service = buildService();
    const buffer = await buildPdf(3);

    const result = await service.validate({ buffer, originalname: "circular.pdf" });

    expect(result.detectedMimeType).toBe("application/pdf");
    expect(result.pageCount).toBe(3);
  });

  it("rejects a PDF exceeding the configured max page count", async () => {
    const service = buildService({ UPLOAD_MAX_PDF_PAGES: 2 });
    const buffer = await buildPdf(3);

    await expect(service.validate({ buffer, originalname: "circular.pdf" })).rejects.toThrow(/maximum of 2 pages/);
  });

  it("rejects a corrupted/malformed PDF", async () => {
    const service = buildService();
    const buffer = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("this is not a real pdf body")]);

    await expect(service.validate({ buffer, originalname: "broken.pdf" })).rejects.toThrow(BadRequestException);
  });

  it("accepts a genuinely valid PNG and checks its real dimensions", async () => {
    const service = buildService();
    const buffer = Buffer.from(MINIMAL_PNG_BASE64, "base64");

    const result = await service.validate({ buffer, originalname: "screenshot.png" });

    expect(result.detectedMimeType).toBe("image/png");
    expect(result.pageCount).toBeNull();
  });

  it("rejects an image exceeding the configured max dimension", async () => {
    const service = buildService({ UPLOAD_MAX_IMAGE_DIMENSION_PX: 0 }); // the 1x1 fixture is still "too big"
    const buffer = Buffer.from(MINIMAL_PNG_BASE64, "base64");

    await expect(service.validate({ buffer, originalname: "screenshot.png" })).rejects.toThrow(/exceed the maximum/);
  });

  it("never trusts the filename extension over the file's actual magic bytes", async () => {
    const service = buildService();
    const buffer = Buffer.from(MINIMAL_PNG_BASE64, "base64"); // real PNG bytes

    await expect(service.validate({ buffer, originalname: "totally-a-pdf.pdf" })).rejects.toThrow(
      /extension does not match/,
    );
  });

  it("rejects a file type outside the allowlist even if its magic bytes are genuinely recognized", async () => {
    const service = buildService({ UPLOAD_ALLOWED_MIME_TYPES: "application/pdf" });
    const buffer = Buffer.from(MINIMAL_PNG_BASE64, "base64");

    await expect(service.validate({ buffer, originalname: "screenshot.png" })).rejects.toThrow(/Unsupported file type/);
  });

  it("rejects an unrecognized/unsupported format outright (e.g. plain text)", async () => {
    const service = buildService();
    const buffer = Buffer.from("just some plain text, not a real document");

    await expect(service.validate({ buffer, originalname: "notes.pdf" })).rejects.toThrow(/Unrecognized or unsupported/);
  });

  it("rejects an executable disguised with a document extension (Windows PE header)", async () => {
    const service = buildService();
    // "MZ" DOS header + enough padding for file-type's detector to look at.
    const buffer = Buffer.concat([Buffer.from([0x4d, 0x5a]), Buffer.alloc(4096)]);

    await expect(service.validate({ buffer, originalname: "circular.pdf" })).rejects.toThrow(BadRequestException);
  });

  it("rejects an oversized file before doing any content inspection", async () => {
    const service = buildService({ UPLOAD_MAX_FILE_SIZE_BYTES: 10 });
    const buffer = await buildPdf(1);

    await expect(service.validate({ buffer, originalname: "circular.pdf" })).rejects.toThrow(/maximum allowed size/);
  });

  it("rejects an empty file", async () => {
    const service = buildService();
    await expect(service.validate({ buffer: Buffer.alloc(0), originalname: "empty.pdf" })).rejects.toThrow(/empty/);
  });
});
