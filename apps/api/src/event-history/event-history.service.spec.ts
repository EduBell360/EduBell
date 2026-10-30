import { NotFoundException } from "@nestjs/common";
import { ChangeType, CreatedByType } from "@edubell/shared-types";
import { FakePrismaService } from "../database/test-prisma.helper";
import { EventHistoryService } from "./event-history.service";

const ACCOUNT_A = "aaaaaaaa-0000-0000-0000-000000000001";
const ACCOUNT_B = "bbbbbbbb-0000-0000-0000-000000000002";

function buildService() {
  const prisma = new FakePrismaService();
  const service = new EventHistoryService(prisma as never);
  return { service, prisma };
}

async function seedEventForAccount(prisma: FakePrismaService, accountId: string) {
  const child = await prisma.child.create({
    data: { accountId, firstName: "Riya", lastName: null, dateOfBirth: null, grade: null, schoolId: null, schoolName: null, status: "ACTIVE", deletedAt: null },
  });
  const event = await prisma.event.create({
    data: {
      accountId,
      childId: child.id,
      title: "Maths Exam",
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
    },
  });
  return { child, event };
}

describe("EventHistoryService", () => {
  it("record() with fieldChanges writes one row per field", async () => {
    const { service, prisma } = buildService();
    const { event } = await seedEventForAccount(prisma, ACCOUNT_A);

    await service.record(event.id, CreatedByType.PARENT, ChangeType.UPDATE, [
      { fieldName: "title", oldValue: "Old title", newValue: "New title" },
      { fieldName: "startDateTime", oldValue: null, newValue: "2026-09-01T00:00:00.000Z" },
    ]);

    const rows = prisma.eventChangeHistory._all();
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.fieldName).sort()).toEqual(["startDateTime", "title"]);
  });

  it("record() with no fieldChanges (CREATE/DELETE) still writes one whole-record row", async () => {
    const { service, prisma } = buildService();
    const { event } = await seedEventForAccount(prisma, ACCOUNT_A);

    await service.record(event.id, CreatedByType.PARENT, ChangeType.CREATE, []);

    const rows = prisma.eventChangeHistory._all();
    expect(rows).toHaveLength(1);
    expect(rows[0].fieldName).toBeNull();
    expect(rows[0].changeType).toBe("CREATE");
  });

  it("findAllForEvent returns rows scoped to the caller's own event, newest first", async () => {
    const { service, prisma } = buildService();
    const { event } = await seedEventForAccount(prisma, ACCOUNT_A);
    await service.record(event.id, CreatedByType.PARENT, ChangeType.CREATE, []);
    await service.record(event.id, CreatedByType.PARENT, ChangeType.UPDATE, [{ fieldName: "title", oldValue: "A", newValue: "B" }]);

    const result = await service.findAllForEvent(ACCOUNT_A, event.id);

    expect(result).toHaveLength(2);
    expect(result[0].changeType).toBe("UPDATE"); // most recent first
  });

  it("findAllForEvent throws NotFoundException for an event belonging to another account", async () => {
    const { service, prisma } = buildService();
    const { event } = await seedEventForAccount(prisma, ACCOUNT_B);

    await expect(service.findAllForEvent(ACCOUNT_A, event.id)).rejects.toThrow(NotFoundException);
  });

  it("findAllForEvent throws NotFoundException for an unknown event id", async () => {
    const { service } = buildService();
    await expect(service.findAllForEvent(ACCOUNT_A, "00000000-0000-0000-0000-000000000000")).rejects.toThrow(
      NotFoundException,
    );
  });
});
