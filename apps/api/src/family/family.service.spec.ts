import { AuditLogService } from "../audit/audit-log.service";
import type { AccountContext } from "../common/decorators/current-account.decorator";
import { FakePrismaService } from "../database/test-prisma.helper";
import { FamilyService } from "./family.service";

/// Joining, removing and leaving are covered end to end in
/// test/critical-flows.e2e-spec.ts.
async function setup(displayName = "Priya Sharma") {
  const prisma = new FakePrismaService();
  const sendMessage = jest.fn().mockResolvedValue({});
  const service = new FamilyService(prisma as never, {} as never, new AuditLogService(prisma as never), { sendMessage }, {} as never);
  const owner = await prisma.account.create({ data: { email: "priya@example.com", displayName, familyId: null, deletedAt: null } as never });
  return { prisma, service, sendMessage, me: { id: owner.id, familyId: owner.id, email: "priya@example.com" } as AccountContext };
}

describe("FamilyService invites", () => {
  it("takes links out of the name that goes into the email", async () => {
    const { service, sendMessage, me } = await setup("Win at http://evil.example/x\n");
    await service.invite(me, "rahul@example.com");
    const { subject, text } = sendMessage.mock.calls[0][0];
    expect(subject + text).not.toMatch(/:\/\/|evil\.example/);
  });

  it("keeps names in Indian scripts whole", async () => {
    const { service, sendMessage, me } = await setup("प्रिया शर्मा");
    await service.invite(me, "rahul@example.com");
    expect(sendMessage.mock.calls[0][0].subject).toContain("प्रिया शर्मा");
  });

  it("stops at six adults, counting open invites but not a repeat of the same one", async () => {
    const { service, me } = await setup();
    for (const n of [1, 2, 3, 4, 5]) await service.invite(me, `adult${n}@example.com`);
    await expect(service.invite(me, "adult6@example.com")).rejects.toThrow();
    expect((await service.invite(me, "adult5@example.com")).invites).toHaveLength(5);
  });

  it("stops at ten invites a day", async () => {
    const { service, me } = await setup();
    for (let n = 0; n < 10; n++) await service.invite(me, "rahul@example.com");
    await expect(service.invite(me, "rahul@example.com")).rejects.toThrow();
  });

  it("refuses someone already in the family", async () => {
    const { service, me } = await setup();
    await expect(service.invite(me, "Priya@Example.com")).rejects.toThrow();
  });
});
