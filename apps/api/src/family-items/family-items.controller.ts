import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { FamilyItemsService } from "./family-items.service";
import { ReviewQuestionsService } from "./review-questions.service";
import { CreateFamilyItemDto } from "./dto/create-family-item.dto";
import { AssignChildDto } from "./dto/assign-child.dto";
import { ReviewFamilyItemsDto } from "./dto/review-family-items.dto";
import { UpdateFamilyItemDto } from "./dto/update-family-item.dto";
import { RejectFamilyItemDto } from "./dto/reject-family-item.dto";
import { MergeFamilyItemDto } from "./dto/merge-family-item.dto";
import { AnswerReviewQuestionDto } from "./dto/answer-review-question.dto";
import { FamilyItemResponseDto } from "./dto/family-item-response.dto";
import { ReviewQuestionResponseDto } from "./dto/review-question-response.dto";

/// Brief §5 stage 7 review screen: confirm / edit / reject / merge, plus
/// D26's blocking review questions. Distinct from the legacy /events
/// controller — this is the Document Engine's own review surface.
@ApiTags("family-items")
@ApiBearerAuth()
@Controller({ version: "1" })
export class FamilyItemsController {
  constructor(
    private readonly familyItemsService: FamilyItemsService,
    private readonly reviewQuestionsService: ReviewQuestionsService,
  ) {}

  @Get("family-items")
  @ApiOkResponse({ type: FamilyItemResponseDto, isArray: true })
  findAll(@CurrentAccount() account: AccountContext, @Query("uploadId") uploadId?: string): Promise<FamilyItemResponseDto[]> {
    return this.familyItemsService.findAllForAccount(account.familyId, uploadId);
  }

  @Get("family-items/:id")
  @ApiOkResponse({ type: FamilyItemResponseDto })
  findOne(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<FamilyItemResponseDto> {
    return this.familyItemsService.findOneForAccount(account.familyId, id);
  }

  /// EduBell-Mobile's manual "Add Event" form — the one creation path with
  /// no Upload behind it (every other family_item originates from one).
  @Post("family-items")
  @ApiOkResponse({ type: FamilyItemResponseDto })
  create(@CurrentAccount() account: AccountContext, @Body() dto: CreateFamilyItemDto): Promise<FamilyItemResponseDto> {
    return this.familyItemsService.create(account.familyId, dto);
  }

  @Post("family-items/assign-child")
  @ApiOkResponse({ type: FamilyItemResponseDto, isArray: true })
  assignChild(@CurrentAccount() account: AccountContext, @Body() dto: AssignChildDto): Promise<FamilyItemResponseDto[]> {
    return this.familyItemsService.assignChild(account.familyId, dto.itemIds, dto.childId);
  }

  @Post("family-items/review")
  @ApiOkResponse({ type: FamilyItemResponseDto, isArray: true })
  review(@CurrentAccount() account: AccountContext, @Body() dto: ReviewFamilyItemsDto): Promise<FamilyItemResponseDto[]> {
    return this.familyItemsService.review(account.familyId, dto.itemIds, dto.decision);
  }

  @Patch("family-items/:id")
  @ApiOkResponse({ type: FamilyItemResponseDto })
  update(
    @CurrentAccount() account: AccountContext,
    @Param("id") id: string,
    @Body() dto: UpdateFamilyItemDto,
  ): Promise<FamilyItemResponseDto> {
    return this.familyItemsService.update(account.familyId, id, dto);
  }

  /// Hard delete from the parent's point of view — EduBell-Mobile's
  /// existing destructive "this can't be undone" confirm-alert UX,
  /// unchanged; see FamilyItemsService.remove()'s doc comment for why
  /// this is a timestamped soft-delete under the hood.
  @Delete("family-items/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<void> {
    return this.familyItemsService.remove(account.familyId, id);
  }

  @Post("family-items/:id/confirm")
  @ApiOkResponse({ type: FamilyItemResponseDto })
  confirm(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<FamilyItemResponseDto> {
    return this.familyItemsService.confirm(account.familyId, id);
  }

  @Post("family-items/:id/reject")
  @ApiOkResponse({ type: FamilyItemResponseDto })
  reject(
    @CurrentAccount() account: AccountContext,
    @Param("id") id: string,
    @Body() dto: RejectFamilyItemDto,
  ): Promise<FamilyItemResponseDto> {
    return this.familyItemsService.reject(account.familyId, id, dto.reason);
  }

  @Post("family-items/:id/merge")
  @ApiOkResponse({ type: FamilyItemResponseDto })
  merge(
    @CurrentAccount() account: AccountContext,
    @Param("id") id: string,
    @Body() dto: MergeFamilyItemDto,
  ): Promise<FamilyItemResponseDto> {
    return this.familyItemsService.merge(account.familyId, id, dto.mergeIntoId);
  }

  @Post("family-items/:id/report-reuse")
  @ApiOkResponse({ type: FamilyItemResponseDto })
  reportReuse(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<FamilyItemResponseDto> {
    return this.familyItemsService.reportReuse(account.familyId, id);
  }

  @Get("review-questions")
  @ApiOkResponse({ type: ReviewQuestionResponseDto, isArray: true })
  findOpenQuestions(@CurrentAccount() account: AccountContext): Promise<ReviewQuestionResponseDto[]> {
    return this.reviewQuestionsService.findOpenForAccount(account.familyId);
  }

  @Patch("review-questions/:id")
  @ApiOkResponse({ type: ReviewQuestionResponseDto })
  answerQuestion(
    @CurrentAccount() account: AccountContext,
    @Param("id") id: string,
    @Body() dto: AnswerReviewQuestionDto,
  ): Promise<ReviewQuestionResponseDto> {
    return this.reviewQuestionsService.answer(account.familyId, id, dto);
  }
}
