import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { AppConfigService } from "../config/app-config.service";
import type { AccountContext } from "../common/decorators/current-account.decorator";
import { detectFileType } from "../file-validation/magic-byte-detector";
import { EMAIL_PROVIDER, type EmailAttachment, type EmailProvider } from "../providers/email/email-provider.interface";
import { SupportRequestCategory, type CreateSupportRequestDto } from "./dto/create-support-request.dto";

const CATEGORY_SUBJECT_LABEL: Record<SupportRequestCategory, string> = {
  [SupportRequestCategory.PROBLEM]: "support request",
  [SupportRequestCategory.FEEDBACK]: "feedback",
};

/// Support attachments are image/screenshot only (spec: "upload from
/// gallery... allow image and screenshot type") — no PDF, unlike general
/// document upload, so this is its own narrower allowlist rather than
/// reusing DocumentValidationService's.
const ALLOWED_ATTACHMENT_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"]);

/// Contact Us form (apps/mobile/app/(app)/contact-us) — sends the parent's
/// message straight to SUPPORT_EMAIL via the existing EmailProvider
/// abstraction, with the optional single image attached, rather than
/// storing anything: there's no async pipeline for a one-shot support
/// request the way there is for a Document (see DocumentsService), so this
/// never touches StorageProvider.
@Injectable()
export class SupportService {
  constructor(
    private readonly config: AppConfigService,
    @Inject(EMAIL_PROVIDER) private readonly emailProvider: EmailProvider,
  ) {}

  async submit(account: AccountContext, dto: CreateSupportRequestDto, file: Express.Multer.File | undefined): Promise<void> {
    const attachments = file ? [this.validateAttachment(file)] : undefined;
    const category = dto.category ?? SupportRequestCategory.PROBLEM;

    await this.emailProvider.sendMessage({
      to: this.config.get("SUPPORT_EMAIL"),
      replyTo: dto.email,
      subject: `EduBell ${CATEGORY_SUBJECT_LABEL[category]} from ${dto.email}`,
      text: [
        `Contact email: ${dto.email}`,
        `Account: ${account.email} (${account.phoneNumber})`,
        "",
        dto.description,
      ].join("\n"),
      attachments,
    });
  }

  private validateAttachment(file: Express.Multer.File): EmailAttachment {
    const maxBytes = this.config.get("SUPPORT_MAX_ATTACHMENT_SIZE_BYTES");
    if (file.buffer.length === 0) {
      throw new BadRequestException("The attached file is empty.");
    }
    if (file.buffer.length > maxBytes) {
      throw new BadRequestException(`Attachment exceeds the maximum allowed size of ${Math.floor(maxBytes / (1024 * 1024))} MB.`);
    }

    // Untrusted input, same as DocumentValidationService — never trust the
    // client-supplied mimetype, sniff the real bytes instead.
    const detected = detectFileType(file.buffer);
    if (!detected || !ALLOWED_ATTACHMENT_MIME_TYPES.has(detected.mime)) {
      throw new BadRequestException("Only image/screenshot attachments (JPG, PNG, HEIC, HEIF, WebP) are supported.");
    }

    return { filename: file.originalname, content: file.buffer, contentType: detected.mime };
  }
}
