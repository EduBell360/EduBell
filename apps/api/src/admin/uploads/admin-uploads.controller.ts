import { Controller, Get, Param, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../guards/admin.guard";
import { AdminRoleDirectoryService } from "../admin-role-directory.service";
import { CurrentAccount, type AccountContext } from "../../common/decorators/current-account.decorator";
import { PaginatedDto, type Paginated, PaginationQueryDto } from "../dto/pagination.dto";
import { AdminUploadsService } from "./admin-uploads.service";
import {
  AdminUploadDetailDto,
  AdminUploadSearchQueryDto,
  AdminUploadSummaryDto,
  AdminSignedUrlDto,
} from "./dto/admin-upload.dto";

/// Uploads (Document Engine replacement for the old Documents/Uploads admin
/// screen, Phase 2 Module 4). Every route resolves its own AdminGuard
/// explicitly (never inherited) per the plan's module layout convention.
/// Only GET /admin/uploads/:id/original is audited (a sensitive read); the
/// three list/detail routes are routine browsing.
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller({ path: "admin/uploads", version: "1" })
export class AdminUploadsController {
  constructor(
    private readonly adminUploadsService: AdminUploadsService,
    private readonly roleDirectory: AdminRoleDirectoryService,
  ) {}

  @Get()
  @ApiOkResponse({ type: PaginatedDto(AdminUploadSummaryDto) })
  findAll(@Query() query: AdminUploadSearchQueryDto): Promise<Paginated<AdminUploadSummaryDto>> {
    return this.adminUploadsService.findAll(query);
  }

  // Registered before ":uploadId" so Nest's route matching resolves this
  // literal path first.
  @Get("review-queue")
  @ApiOkResponse({ type: PaginatedDto(AdminUploadSummaryDto) })
  findReviewQueue(@Query() query: PaginationQueryDto): Promise<Paginated<AdminUploadSummaryDto>> {
    return this.adminUploadsService.findReviewQueue(query);
  }

  @Get(":uploadId")
  @ApiOkResponse({ type: AdminUploadDetailDto })
  findOne(@Param("uploadId") uploadId: string): Promise<AdminUploadDetailDto> {
    return this.adminUploadsService.findOne(uploadId);
  }

  @Get(":uploadId/original")
  @ApiOkResponse({ type: AdminSignedUrlDto })
  getOriginal(
    @Param("uploadId") uploadId: string,
    @CurrentAccount() account: AccountContext,
  ): Promise<AdminSignedUrlDto> {
    return this.adminUploadsService.getOriginalSignedUrl(uploadId, this.toCaller(account));
  }

  private toCaller(account: AccountContext) {
    return { id: account.id, email: account.email, role: this.roleDirectory.getRoleLabel(account.email) };
  }
}
