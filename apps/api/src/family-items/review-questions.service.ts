import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { ReviewQuestionStatus, ReviewQuestionType } from "@edubell/shared-types";
import { PrismaService } from "../database/prisma.service";
import { matchChildForItem, type FamilyChildLite } from "../uploads/item-child-matcher";
import type { AnswerReviewQuestionDto } from "./dto/answer-review-question.dto";
import type { ReviewQuestionResponseDto } from "./dto/review-question-response.dto";

/// Brief D26: open parent questions (child/date/section label) that block
/// an item from reaching the Timeline/reminders until answered. Answering a
/// SECTION_LABEL question resolves this family's own item (matches its
/// resolvedGrades/resolvedSections against the account's children); the
/// cross-family "becomes the school default after 3 matching answers"
/// learning loop (D19's school_section_map) is wired in the dedup/reuse
/// step, once documents carry a resolved schoolId to key it by.
@Injectable()
export class ReviewQuestionsService {
  constructor(private readonly prisma: PrismaService) {}

  async findOpenForAccount(accountId: string): Promise<ReviewQuestionResponseDto[]> {
    const items = await this.prisma.familyItem.findMany({ where: { accountId, deletedAt: null }, select: { id: true } });
    const ids = items.map((i) => i.id);
    const questions = ids.length
      ? await this.prisma.reviewQuestion.findMany({ where: { familyItemId: { in: ids }, status: ReviewQuestionStatus.OPEN } })
      : [];
    return questions.map((q) => this.toResponseDto(q));
  }

  async answer(accountId: string, questionId: string, dto: AnswerReviewQuestionDto): Promise<ReviewQuestionResponseDto> {
    const question = await this.prisma.reviewQuestion.findUnique({ where: { id: questionId } });
    if (!question) throw new NotFoundException("Review question not found.");

    const familyItem = await this.prisma.familyItem.findUnique({ where: { id: question.familyItemId } });
    if (!familyItem || familyItem.accountId !== accountId || familyItem.deletedAt) {
      throw new NotFoundException("Review question not found.");
    }

    // Idempotent — answering an already-answered question is a no-op, not
    // an error, same discipline as EventsService.confirmReview.
    if (question.status === ReviewQuestionStatus.ANSWERED) {
      return this.toResponseDto(question);
    }

    if (question.questionType === ReviewQuestionType.CHILD) {
      if (!dto.childId) throw new BadRequestException("childId is required to answer a CHILD review question.");
      const child = await this.prisma.child.findUnique({ where: { id: dto.childId } });
      if (!child || child.accountId !== accountId || child.deletedAt) {
        throw new BadRequestException("childId does not reference a child you own.");
      }
      await this.prisma.familyItem.update({ where: { id: familyItem.id }, data: { childId: dto.childId } });
    } else if (question.questionType === ReviewQuestionType.DATE) {
      if (!dto.date) throw new BadRequestException("date is required to answer a DATE review question.");
      await this.prisma.familyItem.update({ where: { id: familyItem.id }, data: { dateStart: new Date(dto.date) } });
    } else if (question.questionType === ReviewQuestionType.SECTION_LABEL) {
      if (!dto.resolvedGrades || dto.resolvedGrades.length === 0) {
        throw new BadRequestException("resolvedGrades is required to answer a SECTION_LABEL review question.");
      }
      const childRows = await this.prisma.child.findMany({ where: { accountId, deletedAt: null } });
      const children: FamilyChildLite[] = childRows.map((c) => ({ id: c.id, grade: c.grade, section: c.section }));
      const match = matchChildForItem(
        { school_section_label: null, grades: dto.resolvedGrades, sections: dto.resolvedSections ?? [] },
        children,
        null,
      );
      await this.prisma.familyItem.update({
        where: { id: familyItem.id },
        data: {
          grades: dto.resolvedGrades,
          sections: dto.resolvedSections ?? [],
          ...(match.kind === "matched" ? { childId: match.childId } : {}),
        },
      });
    }

    const answered = await this.prisma.reviewQuestion.update({
      where: { id: questionId },
      data: { status: ReviewQuestionStatus.ANSWERED, answer: dto as object, answeredAt: new Date() },
    });
    return this.toResponseDto(answered);
  }

  private toResponseDto(question: {
    id: string;
    familyItemId: string;
    questionType: string;
    status: string;
    nudgedAt: Date | null;
    createdAt: Date;
  }): ReviewQuestionResponseDto {
    return {
      id: question.id,
      familyItemId: question.familyItemId,
      questionType: question.questionType as ReviewQuestionResponseDto["questionType"],
      status: question.status as ReviewQuestionResponseDto["status"],
      nudgedAt: question.nudgedAt,
      createdAt: question.createdAt,
    };
  }
}
