import { Controller, Get, Param, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../guards/admin.guard";
import { AdminRoleDirectoryService } from "../admin-role-directory.service";
import { CurrentAccount, type AccountContext } from "../../common/decorators/current-account.decorator";
import { PaginatedDto, type Paginated, PaginationQueryDto } from "../dto/pagination.dto";
import { AdminDocumentsService } from "./admin-documents.service";
import {
  AdminDocumentDetailDto,
  AdminDocumentSearchQueryDto,
  AdminDocumentSummaryDto,
  AdminSignedUrlDto,
} from "./dto/admin-document.dto";

/// Documents/Uploads (Phase 2, Module 4). Every route resolves its own
/// AdminGuard explicitly (never inherited) per the plan's module layout
/// convention. Only GET /admin/documents/:id/original is audited (a
/// sensitive read); the three list/detail routes are routine browsing.
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller({ path: "admin/documents", version: "1" })
export class AdminDocumentsController {
  constructor(
    private readonly adminDocumentsService: AdminDocumentsService,
    private readonly roleDirectory: AdminRoleDirectoryService,
  ) {}

  @Get()
  @ApiOkResponse({ type: PaginatedDto(AdminDocumentSummaryDto) })
  findAll(@Query() query: AdminDocumentSearchQueryDto): Promise<Paginated<AdminDocumentSummaryDto>> {
    return this.adminDocumentsService.findAll(query);
  }

  // Registered before ":documentId" so Nest's route matching resolves this
  // literal path first, exactly like DocumentsController's equivalent ordering.
  @Get("review-queue")
  @ApiOkResponse({ type: PaginatedDto(AdminDocumentSummaryDto) })
  findReviewQueue(@Query() query: PaginationQueryDto): Promise<Paginated<AdminDocumentSummaryDto>> {
    return this.adminDocumentsService.findReviewQueue(query);
  }

  @Get(":documentId")
  @ApiOkResponse({ type: AdminDocumentDetailDto })
  findOne(@Param("documentId") documentId: string): Promise<AdminDocumentDetailDto> {
    return this.adminDocumentsService.findOne(documentId);
  }

  @Get(":documentId/original")
  @ApiOkResponse({ type: AdminSignedUrlDto })
  getOriginal(
    @Param("documentId") documentId: string,
    @CurrentAccount() account: AccountContext,
  ): Promise<AdminSignedUrlDto> {
    return this.adminDocumentsService.getOriginalSignedUrl(documentId, this.toCaller(account));
  }

  private toCaller(account: AccountContext) {
    return { id: account.id, email: account.email, role: this.roleDirectory.getRoleLabel(account.email) };
  }
}
