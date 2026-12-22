import { BadRequestException, Injectable } from "@nestjs/common";
import { imageSize } from "image-size";
import { PDFDocument } from "pdf-lib";
import { AppConfigService } from "../config/app-config.service";
import { detectFileType } from "./magic-byte-detector";

export interface ValidatedFile {
  detectedMimeType: string;
  sizeBytes: number;
  pageCount: number | null;
}

const IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"]);

/// One extension family per detected MIME type (spec §19: "file extension
/// validation") — a file whose *content* is genuinely a PDF but whose name
/// ends in .jpg is rejected here, even though the magic-byte check alone
/// would have accepted it.
const ALLOWED_EXTENSIONS: Record<string, string[]> = {
  "application/pdf": ["pdf"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/heic": ["heic"],
  "image/heif": ["heif", "heic"],
  "image/webp": ["webp"],
};

/// Uploaded documents are UNTRUSTED INPUT (spec §20) — every check here
/// operates on the file's actual bytes, never on the client-supplied
/// mimetype or the filename's extension alone (spec §19: "Never trust
/// client-provided MIME types"). Runs entirely before anything touches
/// storage or the database — a file that fails any check here was never
/// written anywhere.
@Injectable()
export class DocumentValidationService {
  constructor(private readonly config: AppConfigService) {}

  async validate(file: { buffer: Buffer; originalname: string }): Promise<ValidatedFile> {
    const maxBytes = this.config.get("UPLOAD_MAX_FILE_SIZE_BYTES");
    if (file.buffer.length === 0) {
      throw new BadRequestException("The uploaded file is empty.");
    }
    if (file.buffer.length > maxBytes) {
      throw new BadRequestException(`File exceeds the maximum allowed size of ${Math.floor(maxBytes / (1024 * 1024))} MB.`);
    }

    const detected = detectFileType(file.buffer);
    if (!detected) {
      throw new BadRequestException("Unrecognized or unsupported file format.");
    }

    const allowedMimeTypes = this.config
      .get("UPLOAD_ALLOWED_MIME_TYPES")
      .split(",")
      .map((s) => s.trim());
    if (!allowedMimeTypes.includes(detected.mime)) {
      throw new BadRequestException(
        `Unsupported file type: ${detected.mime}. Supported types: PDF, JPG, PNG, HEIC, HEIF, WebP.`,
      );
    }

    const extension = file.originalname.split(".").pop()?.toLowerCase();
    const allowedExtensions = ALLOWED_EXTENSIONS[detected.mime] ?? [];
    if (!extension || !allowedExtensions.includes(extension)) {
      throw new BadRequestException("The file extension does not match its actual content type.");
    }

    let pageCount: number | null = null;
    if (detected.mime === "application/pdf") {
      pageCount = await this.validatePdf(file.buffer);
    } else if (IMAGE_MIME_TYPES.has(detected.mime)) {
      this.validateImageDimensions(file.buffer);
    }

    return { detectedMimeType: detected.mime, sizeBytes: file.buffer.length, pageCount };
  }

  private async validatePdf(buffer: Buffer): Promise<number> {
    const maxPages = this.config.get("UPLOAD_MAX_PDF_PAGES");
    let pageCount: number;
    try {
      // pdf-lib parses lazily — a malformed structure often doesn't throw
      // until getPageCount()/getPages() actually walks the page tree, not
      // at load() time, so both calls need to be inside this one try.
      const pdf = await PDFDocument.load(buffer, { ignoreEncryption: true });
      pageCount = pdf.getPageCount();
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException("The PDF file appears to be corrupted or unreadable.");
    }
    if (pageCount > maxPages) {
      throw new BadRequestException(`PDF exceeds the maximum of ${maxPages} pages.`);
    }
    return pageCount;
  }

  /// image-size's HEIC/HEIF coverage varies across encoder variants — a
  /// parsing failure here is treated as "can't verify" rather than
  /// "reject", since blocking every HEIC screenshot (a spec-mandated
  /// supported format, spec §19) over a parsing library gap would be worse
  /// than skipping this one defense-in-depth check for that file.
  private validateImageDimensions(buffer: Buffer): void {
    const maxDimension = this.config.get("UPLOAD_MAX_IMAGE_DIMENSION_PX");
    try {
      const { width, height } = imageSize(buffer);
      if (width && height && (width > maxDimension || height > maxDimension)) {
        throw new BadRequestException(`Image dimensions exceed the maximum of ${maxDimension}x${maxDimension} pixels.`);
      }
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      // image-size couldn't parse this format's dimensions — skip, don't reject.
    }
  }
}
