import { Body, Controller, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiConsumes, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { CreateSupportRequestDto } from "./dto/create-support-request.dto";
import { SupportService } from "./support.service";

/// Safety net above SupportService's real (env-driven) attachment size
/// check — same rationale as DocumentsController's MULTER_HARD_CEILING_BYTES,
/// just a smaller ceiling since support attachments are image-only.
const MULTER_HARD_CEILING_BYTES = 10 * 1024 * 1024;

@ApiTags("support")
@ApiBearerAuth()
@Controller({ path: "support", version: "1" })
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Post()
  @ApiConsumes("multipart/form-data")
  @ApiOkResponse()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MULTER_HARD_CEILING_BYTES } }))
  async submit(
    @CurrentAccount() account: AccountContext,
    @Body() dto: CreateSupportRequestDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<{ success: true }> {
    await this.supportService.submit(account, dto, file);
    return { success: true };
  }
}
