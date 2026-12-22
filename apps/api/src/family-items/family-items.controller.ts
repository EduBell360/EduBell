import { Body, Controller, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { FamilyItemsService } from "./family-items.service";
import { ReviewQuestionsService } from "./review-questions.service";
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
    return this.familyItemsService.findAllForAccount(account.id, uploadId);
  }

  @Get("family-items/:id")
  @ApiOkResponse({ type: FamilyItemResponseDto })
  findOne(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<FamilyItemResponseDto> {
    return this.familyItemsService.findOneForAccount(account.id, id);
  }

  @Patch("family-items/:id")
  @ApiOkResponse({ type: FamilyItemResponseDto })
  update(
    @CurrentAccount() account: AccountContext,
    @Param("id") id: string,
    @Body() dto: UpdateFamilyItemDto,
  ): Promise<FamilyItemResponseDto> {
    return this.familyItemsService.update(account.id, id, dto);
  }

  @Post("family-items/:id/confirm")
  @ApiOkResponse({ type: FamilyItemResponseDto })
  confirm(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<FamilyItemResponseDto> {
    return this.familyItemsService.confirm(account.id, id);
  }

  @Post("family-items/:id/reject")
  @ApiOkResponse({ type: FamilyItemResponseDto })
  reject(
    @CurrentAccount() account: AccountContext,
    @Param("id") id: string,
    @Body() dto: RejectFamilyItemDto,
  ): Promise<FamilyItemResponseDto> {
    return this.familyItemsService.reject(account.id, id, dto.reason);
  }

  @Post("family-items/:id/merge")
  @ApiOkResponse({ type: FamilyItemResponseDto })
  merge(
    @CurrentAccount() account: AccountContext,
    @Param("id") id: string,
    @Body() dto: MergeFamilyItemDto,
  ): Promise<FamilyItemResponseDto> {
    return this.familyItemsService.merge(account.id, id, dto.mergeIntoId);
  }

  @Post("family-items/:id/report-reuse")
  @ApiOkResponse({ type: FamilyItemResponseDto })
  reportReuse(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<FamilyItemResponseDto> {
    return this.familyItemsService.reportReuse(account.id, id);
  }

  @Get("review-questions")
  @ApiOkResponse({ type: ReviewQuestionResponseDto, isArray: true })
  findOpenQuestions(@CurrentAccount() account: AccountContext): Promise<ReviewQuestionResponseDto[]> {
    return this.reviewQuestionsService.findOpenForAccount(account.id);
  }

  @Patch("review-questions/:id")
  @ApiOkResponse({ type: ReviewQuestionResponseDto })
  answerQuestion(
    @CurrentAccount() account: AccountContext,
    @Param("id") id: string,
    @Body() dto: AnswerReviewQuestionDto,
  ): Promise<ReviewQuestionResponseDto> {
    return this.reviewQuestionsService.answer(account.id, id, dto);
  }
}
