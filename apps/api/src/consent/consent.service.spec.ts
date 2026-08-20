import { NotFoundException } from "@nestjs/common";
import { FakePrismaService } from "../database/test-prisma.helper";
import { AuditLogService } from "../audit/audit-log.service";
import { ConsentService } from "./consent.service";

const ACCOUNT_A = "aaaaaaaa-0000-0000-0000-000000000001";
const ACCOUNT_B = "bbbbbbbb-0000-0000-0000-000000000002";

function buildService() {
  const prisma = new FakePrismaService();
  const auditLog = new AuditLogService(prisma as never);
  const service = new ConsentService(prisma as never, auditLog);
  return { service, prisma };
}

describe("ConsentService", () => {
  it("grant() creates a new GRANTED record and returns it", async () => {
    const { service } = buildService();

    const result = await service.grant(ACCOUNT_A, {
      consentType: "PRIVACY_POLICY",
      version: "2026-08-01",
      purpose: "Store and process account data.",
    });

    expect(result.consentType).toBe("PRIVACY_POLICY");
    expect(result.status).toBe("GRANTED");
    expect(result.withdrawnAt).toBeNull();
  });

  it("grant() writes a CONSENT_GRANTED audit log row", async () => {
    const { service, prisma } = buildService();

    await service.grant(ACCOUNT_A, { consentType: "PRIVACY_POLICY", version: "v1", purpose: "p" });

    const [row] = prisma.auditLog._all();
    expect(row.action).toBe("CONSENT_GRANTED");
    expect(row.actorType).toBe("PARENT");
    expect(row.actorId).toBe(ACCOUNT_A);
  });

  it("listForAccount() returns only the calling account's records, most recent first", async () => {
    const { service } = buildService();
    await service.grant(ACCOUNT_A, { consentType: "PRIVACY_POLICY", version: "v1", purpose: "p" });
    await service.grant(ACCOUNT_A, { consentType: "DOCUMENT_AI_PROCESSING", version: "v1", purpose: "p2" });
    await service.grant(ACCOUNT_B, { consentType: "PRIVACY_POLICY", version: "v1", purpose: "p" });

    const result = await service.listForAccount(ACCOUNT_A);

    expect(result).toHaveLength(2);
    expect(result[0].consentType).toBe("DOCUMENT_AI_PROCESSING");
    expect(result[1].consentType).toBe("PRIVACY_POLICY");
  });

  it("withdraw() flips the active record to WITHDRAWN and stamps withdrawnAt", async () => {
    const { service } = buildService();
    await service.grant(ACCOUNT_A, { consentType: "PRIVACY_POLICY", version: "v1", purpose: "p" });

    const result = await service.withdraw(ACCOUNT_A, { consentType: "PRIVACY_POLICY" });

    expect(result.status).toBe("WITHDRAWN");
    expect(result.withdrawnAt).not.toBeNull();
  });

  it("withdraw() writes a CONSENT_WITHDRAWN audit log row", async () => {
    const { service, prisma } = buildService();
    await service.grant(ACCOUNT_A, { consentType: "PRIVACY_POLICY", version: "v1", purpose: "p" });

    await service.withdraw(ACCOUNT_A, { consentType: "PRIVACY_POLICY" });

    const auditRows = prisma.auditLog._all();
    expect(auditRows.map((r) => r.action)).toEqual(["CONSENT_GRANTED", "CONSENT_WITHDRAWN"]);
  });

  it("withdraw() throws NotFoundException when there is nothing active to withdraw", async () => {
    const { service } = buildService();

    await expect(service.withdraw(ACCOUNT_A, { consentType: "PRIVACY_POLICY" })).rejects.toThrow(NotFoundException);
  });

  it("withdraw() does not withdraw another account's consent of the same type", async () => {
    const { service } = buildService();
    await service.grant(ACCOUNT_B, { consentType: "PRIVACY_POLICY", version: "v1", purpose: "p" });

    await expect(service.withdraw(ACCOUNT_A, { consentType: "PRIVACY_POLICY" })).rejects.toThrow(NotFoundException);
  });

  it("re-granting after a withdrawal creates a new record rather than reviving the old one", async () => {
    const { service } = buildService();
    await service.grant(ACCOUNT_A, { consentType: "PRIVACY_POLICY", version: "v1", purpose: "p" });
    await service.withdraw(ACCOUNT_A, { consentType: "PRIVACY_POLICY" });
    await service.grant(ACCOUNT_A, { consentType: "PRIVACY_POLICY", version: "v2", purpose: "p" });

    const all = await service.listForAccount(ACCOUNT_A);

    expect(all).toHaveLength(2);
    expect(all[0].status).toBe("GRANTED");
    expect(all[0].version).toBe("v2");
    expect(all[1].status).toBe("WITHDRAWN");
  });
});
