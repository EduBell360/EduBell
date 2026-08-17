import { NotFoundException } from "@nestjs/common";
import { EventType } from "@edubell/shared-types";
import { FakePrismaService } from "../database/test-prisma.helper";
import { EventHistoryService } from "../event-history/event-history.service";
import { EventsService } from "./events.service";

const ACCOUNT_A = "aaaaaaaa-0000-0000-0000-000000000001";
const ACCOUNT_B = "bbbbbbbb-0000-0000-0000-000000000002";

function buildService() {
  const prisma = new FakePrismaService();
  const history = new EventHistoryService(prisma as never);
  const service = new EventsService(prisma as never, history);
  return { service, prisma, history };
}

async function seedChild(prisma: FakePrismaService, accountId: string, firstName = "Riya") {
  return prisma.child.create({
    data: { accountId, firstName, lastName: null, dateOfBirth: null, grade: null, schoolId: null, status: "ACTIVE", deletedAt: null },
  });
}

describe("EventsService", () => {
  it("create() sets the full provenance quartet deterministically, never from client input", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);

    const event = await service.create(ACCOUNT_A, { childId: child.id, title: "Maths Exam", eventType: EventType.EXAM });

    expect(event.createdBy).toBe("PARENT");
    expect(event.inputSource).toBe("MANUAL_ENTRY");
    expect(event.origin).toBe("PARENT");
    expect(event.processingMethod).toBe("MANUAL");
    expect(event.updatedBy).toBe("PARENT");
    expect(event.status).toBe("ACTIVE");
  });

  it("create() rejects a childId that belongs to another account", async () => {
    const { service, prisma } = buildService();
    const otherChild = await seedChild(prisma, ACCOUNT_B);

    await expect(
      service.create(ACCOUNT_A, { childId: otherChild.id, title: "Hijack", eventType: EventType.EXAM }),
    ).rejects.toThrow(NotFoundException);
  });

  it("create() records a CREATE entry in event history", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);
    const event = await service.create(ACCOUNT_A, { childId: child.id, title: "Maths Exam", eventType: EventType.EXAM });

    const history = prisma.eventChangeHistory._all().filter((h) => h.eventId === event.id);
    expect(history).toHaveLength(1);
    expect(history[0].changeType).toBe("CREATE");
  });

  it("findAllForAccount only returns events for the caller's own children", async () => {
    const { service, prisma } = buildService();
    const childA = await seedChild(prisma, ACCOUNT_A);
    const childB = await seedChild(prisma, ACCOUNT_B);
    await service.create(ACCOUNT_A, { childId: childA.id, title: "A's Exam", eventType: EventType.EXAM });
    await service.create(ACCOUNT_B, { childId: childB.id, title: "B's Exam", eventType: EventType.EXAM });

    const result = await service.findAllForAccount(ACCOUNT_A);

    expect(result).toHaveLength(1);
    expect(result[0].title).toBe("A's Exam");
  });

  it("update() records one history row per changed field, and updatedBy is always PARENT", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);
    const event = await service.create(ACCOUNT_A, { childId: child.id, title: "Maths Exam", eventType: EventType.EXAM });

    const updated = await service.update(ACCOUNT_A, event.id, { title: "Physics Exam", location: "Room 4" });

    expect(updated.title).toBe("Physics Exam");
    expect(updated.location).toBe("Room 4");
    expect(updated.updatedBy).toBe("PARENT");

    const updateRows = prisma.eventChangeHistory._all().filter((h) => h.eventId === event.id && h.changeType === "UPDATE");
    expect(updateRows.map((r) => r.fieldName).sort()).toEqual(["location", "title"]);
  });

  it("update() throws NotFoundException for an event belonging to another account", async () => {
    const { service, prisma } = buildService();
    const childB = await seedChild(prisma, ACCOUNT_B);
    const event = await service.create(ACCOUNT_B, { childId: childB.id, title: "Not Yours", eventType: EventType.EXAM });

    await expect(service.update(ACCOUNT_A, event.id, { title: "Hijacked" })).rejects.toThrow(NotFoundException);
  });

  it("update() reassigning childId to another account's child is rejected", async () => {
    const { service, prisma } = buildService();
    const childA = await seedChild(prisma, ACCOUNT_A);
    const childB = await seedChild(prisma, ACCOUNT_B);
    const event = await service.create(ACCOUNT_A, { childId: childA.id, title: "Maths Exam", eventType: EventType.EXAM });

    await expect(service.update(ACCOUNT_A, event.id, { childId: childB.id })).rejects.toThrow(NotFoundException);
  });

  it("update() reassigning childId within the same account records CHILD_REASSIGN", async () => {
    const { service, prisma } = buildService();
    const childA1 = await seedChild(prisma, ACCOUNT_A, "Riya");
    const childA2 = await seedChild(prisma, ACCOUNT_A, "Arjun");
    const event = await service.create(ACCOUNT_A, { childId: childA1.id, title: "Maths Exam", eventType: EventType.EXAM });

    const updated = await service.update(ACCOUNT_A, event.id, { childId: childA2.id });

    expect(updated.childId).toBe(childA2.id);
    const reassignRows = prisma.eventChangeHistory._all().filter((h) => h.changeType === "CHILD_REASSIGN");
    expect(reassignRows).toHaveLength(1);
  });

  it("remove() soft-deletes and records a DELETE entry", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);
    const event = await service.create(ACCOUNT_A, { childId: child.id, title: "Maths Exam", eventType: EventType.EXAM });

    await service.remove(ACCOUNT_A, event.id);

    const [stored] = prisma.event._all();
    expect(stored.status).toBe("DELETED");
    expect(stored.deletedAt).not.toBeNull();
    const deleteRows = prisma.eventChangeHistory._all().filter((h) => h.changeType === "DELETE");
    expect(deleteRows).toHaveLength(1);
  });

  it("remove() throws NotFoundException for an event belonging to another account", async () => {
    const { service, prisma } = buildService();
    const childB = await seedChild(prisma, ACCOUNT_B);
    const event = await service.create(ACCOUNT_B, { childId: childB.id, title: "Not Yours", eventType: EventType.EXAM });

    await expect(service.remove(ACCOUNT_A, event.id)).rejects.toThrow(NotFoundException);
  });

  it("a soft-deleted event no longer appears in findAllForAccount or findOneForAccount", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);
    const event = await service.create(ACCOUNT_A, { childId: child.id, title: "Maths Exam", eventType: EventType.EXAM });
    await service.remove(ACCOUNT_A, event.id);

    expect(await service.findAllForAccount(ACCOUNT_A)).toHaveLength(0);
    await expect(service.findOneForAccount(ACCOUNT_A, event.id)).rejects.toThrow(NotFoundException);
  });
});
