import { NotFoundException } from "@nestjs/common";
import { FakePrismaService } from "../../database/test-prisma.helper";
import { AdminEventHistoryService } from "./admin-event-history.service";

function createEvent(prisma: FakePrismaService, accountId: string, overrides: Record<string, unknown> = {}) {
  return prisma.child
    .create({
      data: {
        accountId,
        firstName: "Riya",
        lastName: "Sharma",
        dateOfBirth: new Date("2015-01-01"),
        grade: "5",
        schoolId: null,
        status: "ACTIVE",
        deletedAt: null,
      } as never,
    })
    .then((child) =>
      prisma.event.create({
        data: {
          childId: child.id,
          title: "Mathematics Examination",
          eventType: "EXAM",
          startDateTime: null,
          endDateTime: null,
          deadline: null,
          description: null,
          location: null,
          sourceDocumentId: null,
          sourcePageNumber: null,
          extractionConfidence: null,
          confidenceOutcome: null,
          confidenceReasons: null,
          createdBy: "PARENT",
          inputSource: "MANUAL_ENTRY",
          origin: "PARENT",
          processingMethod: "MANUAL",
          updatedBy: "PARENT",
          status: "ACTIVE",
          deletedAt: null,
          ...overrides,
        } as never,
      }),
    );
}

describe("AdminEventHistoryService", () => {
  describe("findAllForEvent", () => {
    it("is unscoped — returns history for a real event with no notion of a calling account at all", async () => {
      const prisma = new FakePrismaService();
      // The event belongs to this account, but the service signature never
      // even accepts an accountId parameter (unlike the parent-facing
      // EventHistoryService, which 404s cross-account by design) — there is
      // no "hypothetical caller" whose account this could mismatch against.
      const event = await createEvent(prisma, "22222222-2222-2222-2222-222222222222");
      await prisma.eventChangeHistory.create({
        data: {
          eventId: event.id,
          changedBy: "PARENT",
          changeType: "CREATE",
          fieldName: null,
          oldValue: null,
          newValue: null,
        } as never,
      });
      const service = new AdminEventHistoryService(prisma as never);

      const result = await service.findAllForEvent(event.id);

      expect(result).toHaveLength(1);
      expect(result[0].eventId).toBe(event.id);
      expect(result[0].changeType).toBe("CREATE");
    });

    it("returns multiple rows ordered most-recent-first", async () => {
      const prisma = new FakePrismaService();
      const event = await createEvent(prisma, "22222222-2222-2222-2222-222222222222");
      await prisma.eventChangeHistory.create({
        data: { eventId: event.id, changedBy: "SYSTEM", changeType: "CREATE", fieldName: null, oldValue: null, newValue: null } as never,
      });
      await prisma.eventChangeHistory.create({
        data: { eventId: event.id, changedBy: "PARENT", changeType: "UPDATE", fieldName: "title", oldValue: "Old", newValue: "New" } as never,
      });
      const service = new AdminEventHistoryService(prisma as never);

      const result = await service.findAllForEvent(event.id);

      expect(result).toHaveLength(2);
      expect(result[0].changeType).toBe("UPDATE");
      expect(result[1].changeType).toBe("CREATE");
    });

    it("does not 404 for a soft-deleted event — only a truly nonexistent one", async () => {
      const prisma = new FakePrismaService();
      const event = await createEvent(prisma, "22222222-2222-2222-2222-222222222222", { deletedAt: new Date() });
      const service = new AdminEventHistoryService(prisma as never);

      await expect(service.findAllForEvent(event.id)).resolves.toEqual([]);
    });

    it("throws NotFoundException when the event itself doesn't exist at all", async () => {
      const prisma = new FakePrismaService();
      const service = new AdminEventHistoryService(prisma as never);

      await expect(service.findAllForEvent("missing-id")).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
