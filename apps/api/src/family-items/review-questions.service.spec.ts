import { FakePrismaService } from "../database/test-prisma.helper";
import { ReviewQuestionsService } from "./review-questions.service";

describe("ReviewQuestionsService date answers", () => {
  async function answer(dto: { date: string; time?: string }) {
    const prisma = new FakePrismaService();
    const item = await prisma.familyItem.create({ data: { accountId: "me", time: "9:30 AM", deletedAt: null } as never });
    const question = await prisma.reviewQuestion.create({ data: { familyItemId: item.id, questionType: "DATE", status: "OPEN" } as never });
    await new ReviewQuestionsService(prisma as never).answer("me", question.id, dto);
    const saved = await prisma.familyItem.findUnique({ where: { id: item.id } });
    return [saved?.dateStart?.toISOString(), saved?.time];
  }

  it("saves the day and time picked, and keeps the circular's time when none was", async () => {
    expect(await answer({ date: "2027-01-05", time: "14:00" })).toEqual(["2027-01-05T00:00:00.000Z", "14:00"]);
    expect(await answer({ date: "2027-01-05" })).toEqual(["2027-01-05T00:00:00.000Z", "9:30 AM"]);
  });

  it("reads an older app's UTC moment as the day it is in India", async () => {
    // 5 January, 12:30 AM in India.
    expect((await answer({ date: "2027-01-04T19:00:00.000Z" }))[0]).toBe("2027-01-05T00:00:00.000Z");
  });
});
