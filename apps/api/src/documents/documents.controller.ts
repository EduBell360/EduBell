import { BadRequestException, Body, Controller, Get, Param, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiConsumes, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { DocumentsService } from "./documents.service";
import { CreateTextDocumentDto } from "./dto/create-text-document.dto";
import { DocumentResponseDto } from "./dto/document-response.dto";

/// A hardcoded hard ceiling on top of DocumentValidationService's
/// configurable (env-driven) UPLOAD_MAX_FILE_SIZE_BYTES check — this one
/// exists purely to stop multer from buffering an absurdly large request
/// body into memory before validation ever runs, and is intentionally set
/// well above the real business limit so tightening the configurable limit
/// never requires touching this file.
const MULTER_HARD_CEILING_BYTES = 50 * 1024 * 1024;

@ApiTags("documents")
@ApiBearerAuth()
@Controller({ path: "documents", version: "1" })
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get()
  @ApiOkResponse({ type: DocumentResponseDto, isArray: true })
  findAll(@CurrentAccount() account: AccountContext): Promise<DocumentResponseDto[]> {
    return this.documentsService.findAllForAccount(account.id);
  }

  @Get(":id")
  @ApiOkResponse({ type: DocumentResponseDto })
  findOne(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<DocumentResponseDto> {
    return this.documentsService.findOneForAccount(account.id, id);
  }

  @Post()
  @ApiConsumes("multipart/form-data")
  @ApiOkResponse({ type: DocumentResponseDto })
  // Upload quotas (spec §19) are a distinct, tighter concern than the
  // general per-route rate limit — uploads are expensive (storage write +
  // triggers the async scan/OCR/AI pipeline once later parts consume the
  // queue), unlike a cheap GET.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MULTER_HARD_CEILING_BYTES } }))
  upload(
    @CurrentAccount() account: AccountContext,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<DocumentResponseDto> {
    if (!file) {
      throw new BadRequestException("No file was uploaded (expected a multipart/form-data 'file' field).");
    }
    return this.documentsService.upload(account.id, { buffer: file.buffer, originalname: file.originalname });
  }

  @Post("text")
  @ApiOkResponse({ type: DocumentResponseDto })
  // Same rationale as upload()'s throttle — this enters the same async
  // AI-extraction pipeline, just skipping the file/scan stage entirely.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  uploadText(@CurrentAccount() account: AccountContext, @Body() dto: CreateTextDocumentDto): Promise<DocumentResponseDto> {
    return this.documentsService.uploadText(account.id, dto.text);
  }

  @Post(":id/reprocess")
  @ApiOkResponse({ type: DocumentResponseDto })
  // Same rationale as upload()'s throttle — reprocessing re-enters the same
  // async scan/OCR/AI pipeline, just without the upload step.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  reprocess(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<DocumentResponseDto> {
    return this.documentsService.reprocess(account.id, id);
  }
}
