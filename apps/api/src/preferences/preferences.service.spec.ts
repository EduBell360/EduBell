import { FakePrismaService } from "../database/test-prisma.helper";
import { PreferencesService } from "./preferences.service";

const ACCOUNT_A = "aaaaaaaa-0000-0000-0000-000000000001";

function buildService() {
  const prisma = new FakePrismaService();
  return { service: new PreferencesService(prisma as never), prisma };
}

describe("PreferencesService", () => {
  it("auto-provisions dev-safe defaults (both channels on) the first time an account is read", async () => {
    const { service } = buildService();

    const result = await service.getForAccount(ACCOUNT_A);

    expect(result).toEqual({ pushEnabled: true, whatsappWeeklySummaryOptIn: true });
  });

  it("does not create duplicate rows on repeated reads", async () => {
    const { service, prisma } = buildService();

    await service.getForAccount(ACCOUNT_A);
    await service.getForAccount(ACCOUNT_A);

    expect(prisma.notificationPreference._all()).toHaveLength(2); // one PUSH row, one WHATSAPP row
  });

  it("updates only the field that was provided", async () => {
    const { service } = buildService();

    const result = await service.updateForAccount(ACCOUNT_A, { pushEnabled: false });

    expect(result.pushEnabled).toBe(false);
    expect(result.whatsappWeeklySummaryOptIn).toBe(true); // untouched
  });

  it("updates both fields when both are provided", async () => {
    const { service } = buildService();

    const result = await service.updateForAccount(ACCOUNT_A, { pushEnabled: false, whatsappWeeklySummaryOptIn: false });

    expect(result).toEqual({ pushEnabled: false, whatsappWeeklySummaryOptIn: false });
  });

  it("keeps two accounts' preferences fully independent", async () => {
    const ACCOUNT_B = "bbbbbbbb-0000-0000-0000-000000000002";
    const { service } = buildService();

    await service.updateForAccount(ACCOUNT_A, { pushEnabled: false });
    const resultB = await service.getForAccount(ACCOUNT_B);

    expect(resultB.pushEnabled).toBe(true);
  });
});
