import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { ReviewQuestionStatus, ReviewQuestionType } from "@edubell/shared-types";
import { PrismaService } from "../database/prisma.service";
import { matchChildForItem, type FamilyChildLite } from "../uploads/item-child-matcher";
import { deriveAccountSchoolId } from "../uploads/account-school";
import type { AnswerReviewQuestionDto } from "./dto/answer-review-question.dto";
import type { ReviewQuestionResponseDto } from "./dto/review-question-response.dto";

// D19 bullet 4: "after 3 matching answers from families at the same school
// it becomes the school default" — the brief's own explicit number, not a
// tunable threshold like the Q2 dedup thresholds.
const SCHOOL_DEFAULT_MATCHING_ANSWER_THRESHOLD = 3;

const IST_ISO_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });

/// App builds up to 14 answer with the picked moment in UTC, which before
/// 5:30 AM in India is still the previous day.
function calendarDate(date: string): Date {
  return new Date(date.includes("T") ? IST_ISO_DATE.format(new Date(date)) : date);
}

function sameStringSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((value) => setB.has(value));
}

/// Brief D26: open parent questions (child/date/section label) that block
/// an item from reaching the Timeline/reminders until answered. Answering a
/// SECTION_LABEL question resolves this family's own item (matches its
/// resolvedGrades/resolvedSections against the account's children) and
/// feeds D19's school_section_map learning loop: a resolution identical to
/// the school's current candidate for that label bumps its matching-answer
/// count (becoming the school default at 3); a conflicting resolution is
/// recorded as its own fresh candidate only when none exists yet — once a
/// candidate exists, "conflicting answers keep asking per family" (D19
/// bullet 4), so a disagreeing answer is left to keep asking rather than
/// overwriting or being averaged with it.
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
      await this.prisma.familyItem.update({ where: { id: familyItem.id }, data: { dateStart: calendarDate(dto.date), ...(dto.time ? { time: dto.time } : {}) } });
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

      if (familyItem.schoolSectionLabel) {
        const schoolId = deriveAccountSchoolId(childRows);
        if (schoolId) {
          await this.recordSectionAnswer(schoolId, familyItem.schoolSectionLabel, dto.resolvedGrades, dto.resolvedSections ?? []);
        }
      }
    }

    const answered = await this.prisma.reviewQuestion.update({
      where: { id: questionId },
      data: { status: ReviewQuestionStatus.ANSWERED, answer: dto as object, answeredAt: new Date() },
    });
    return this.toResponseDto(answered);
  }

  /// D19 bullets 4-5: a school admin override (`isDefault` set some other
  /// way) is never touched from here — this only ever counts and promotes
  /// parent answers.
  private async recordSectionAnswer(schoolId: string, label: string, grades: string[], sections: string[]): Promise<void> {
    const existing = await this.prisma.schoolSectionMap.findUnique({ where: { schoolId_label: { schoolId, label } } });

    if (!existing) {
      await this.prisma.schoolSectionMap.create({
        data: { schoolId, label, resolvedGrades: grades, resolvedSections: sections, matchingAnswerCount: 1, isDefault: false },
      });
      return;
    }
    if (existing.isDefault) return;

    const matches = sameStringSet(existing.resolvedGrades, grades) && sameStringSet(existing.resolvedSections, sections);
    if (!matches) return; // conflicting answer — D19: "keep asking per family", don't bump or replace the candidate

    const matchingAnswerCount = existing.matchingAnswerCount + 1;
    await this.prisma.schoolSectionMap.update({
      where: { id: existing.id },
      data: { matchingAnswerCount, isDefault: matchingAnswerCount >= SCHOOL_DEFAULT_MATCHING_ANSWER_THRESHOLD },
    });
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
