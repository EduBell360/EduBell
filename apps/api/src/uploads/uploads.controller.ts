import { Body, Controller, Delete, Get, HttpCode, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { UploadsService } from "./uploads.service";
import { RequestUploadDto } from "./dto/request-upload.dto";
import { RequestUploadResponseDto } from "./dto/request-upload-response.dto";
import { CreateTextUploadDto } from "./dto/create-text-upload.dto";
import { UploadResponseDto } from "./dto/upload-response.dto";

/// Document Engine (brief §5 stages 1-3): direct-to-blob SAS-URL upload,
/// replacing the legacy DocumentsController's multipart-buffer-in-API
/// upload() for every new document going forward. The legacy /documents
/// endpoints stay untouched and fully functional until the removal pass.
@ApiTags("uploads")
@ApiBearerAuth()
@Controller({ path: "uploads", version: "1" })
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Get()
  @ApiOkResponse({ type: UploadResponseDto, isArray: true })
  findAll(@CurrentAccount() account: AccountContext): Promise<UploadResponseDto[]> {
    return this.uploadsService.findAllForAccount(account.familyId);
  }

  @Get(":id")
  @ApiOkResponse({ type: UploadResponseDto })
  findOne(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<UploadResponseDto> {
    return this.uploadsService.findOneForAccount(account.familyId, id);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<void> {
    return this.uploadsService.remove(account.familyId, id);
  }

  @Post("request")
  @ApiOkResponse({ type: RequestUploadResponseDto })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  requestUpload(@CurrentAccount() account: AccountContext, @Body() dto: RequestUploadDto): Promise<RequestUploadResponseDto> {
    return this.uploadsService.requestUpload(account.familyId, dto);
  }

  @Post(":id/confirm")
  @ApiOkResponse({ type: UploadResponseDto })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  confirmUpload(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<UploadResponseDto> {
    return this.uploadsService.confirmUpload(account.familyId, id);
  }

  @Post(":id/retry")
  @ApiOkResponse({ type: UploadResponseDto })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  retry(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<UploadResponseDto> {
    return this.uploadsService.retry(account.familyId, id);
  }

  @Post(":id/split")
  @ApiOkResponse({ type: UploadResponseDto })
  split(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<UploadResponseDto> {
    return this.uploadsService.splitFromGroup(account.familyId, id);
  }

  @Post("text")
  @ApiOkResponse({ type: UploadResponseDto })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  uploadText(@CurrentAccount() account: AccountContext, @Body() dto: CreateTextUploadDto): Promise<UploadResponseDto> {
    return this.uploadsService.uploadText(account.familyId, dto.text, dto.childIdHint);
  }
}
