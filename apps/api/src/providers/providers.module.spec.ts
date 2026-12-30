import * as os from "node:os";
import { Test } from "@nestjs/testing";
import { AppConfigService } from "../config/app-config.service";
import { fakeAppConfigService } from "../config/test-config.helper";
import { DatabaseModule } from "../database/prisma.module";
import { PrismaService } from "../database/prisma.service";
import { FakePrismaService } from "../database/test-prisma.helper";
import { ProvidersModule } from "./providers.module";

import { STORAGE_PROVIDER } from "./storage/storage-provider.interface";
import { LocalDiskStorageProvider } from "./storage/local-disk-storage.provider";
import { CloudflareR2Provider } from "./storage/cloudflare-r2.provider";

import { QUEUE_PROVIDER } from "./queue/queue-provider.interface";
import { LocalInProcessQueueProvider } from "./queue/local-in-process-queue.provider";
import { FileSystemQueueProvider } from "./queue/filesystem-queue.provider";
import { PostgresQueueProvider } from "./queue/postgres-queue.provider";

import { OTP_PROVIDER } from "./otp/otp-provider.interface";
import { MockOTPProvider } from "./otp/mock-otp.provider";
import { ConfigurableHttpOTPProvider } from "./otp/configurable-http-otp.provider";

import { WHATSAPP_PROVIDER } from "./whatsapp/whatsapp-provider.interface";
import { ConsoleWhatsAppProvider } from "./whatsapp/console-whatsapp.provider";
import { ConfigurableHttpWhatsAppProvider } from "./whatsapp/configurable-http-whatsapp.provider";

import { PUSH_PROVIDER } from "./push/push-provider.interface";
import { ConsolePushNotificationProvider } from "./push/console-push.provider";
import { FcmApnsPushProvider } from "./push/fcm-apns.provider";

import { DOCUMENT_AI_PROVIDER } from "./ai/document-ai-provider.interface";
import { ClaudeDocumentAiProvider } from "./ai/claude-document-ai.provider";
import { BedrockDocumentAiProvider } from "./ai/bedrock-document-ai.provider";

/// Proves the whole point of the provider-abstraction layer (spec §7):
/// business code depends only on the interface token; which concrete class
/// backs it is decided purely by the *_PROVIDER env switches, resolved once
/// here rather than scattered across every consumer.
describe("ProvidersModule", () => {
  async function buildModule(envOverrides: Record<string, string>) {
    const moduleRef = await Test.createTestingModule({
      // DatabaseModule is real (@Global()) but its PrismaService is
      // overridden below with the fake — PostgresQueueProvider (Part 33
      // cost-reduction cutover off Azure Service Bus) now needs it injected,
      // same as every other Prisma-backed provider's tests in this repo.
      imports: [ProvidersModule, DatabaseModule],
    })
      .overrideProvider(AppConfigService)
      .useValue(fakeAppConfigService(envOverrides as never))
      .overrideProvider(PrismaService)
      .useValue(new FakePrismaService())
      .compile();
    return moduleRef.init();
  }

  it("resolves every interface token to its dev/mock implementation by default", async () => {
    const moduleRef = await buildModule({
      STORAGE_PROVIDER: "local",
      QUEUE_PROVIDER: "local",
      OTP_PROVIDER: "mock",
      WHATSAPP_PROVIDER: "console",
      PUSH_PROVIDER: "console",
      DOCUMENT_AI_PROVIDER: "claude",
    });

    expect(moduleRef.get(STORAGE_PROVIDER)).toBeInstanceOf(LocalDiskStorageProvider);
    expect(moduleRef.get(QUEUE_PROVIDER)).toBeInstanceOf(LocalInProcessQueueProvider);
    expect(moduleRef.get(OTP_PROVIDER)).toBeInstanceOf(MockOTPProvider);
    expect(moduleRef.get(WHATSAPP_PROVIDER)).toBeInstanceOf(ConsoleWhatsAppProvider);
    expect(moduleRef.get(PUSH_PROVIDER)).toBeInstanceOf(ConsolePushNotificationProvider);
    expect(moduleRef.get(DOCUMENT_AI_PROVIDER)).toBeInstanceOf(ClaudeDocumentAiProvider);

    await moduleRef.close();
  });

  it("resolves DOCUMENT_AI_PROVIDER=bedrock to the AWS Bedrock India fallback (D2)", async () => {
    const moduleRef = await buildModule({
      STORAGE_PROVIDER: "local",
      QUEUE_PROVIDER: "local",
      OTP_PROVIDER: "mock",
      WHATSAPP_PROVIDER: "console",
      PUSH_PROVIDER: "console",
      DOCUMENT_AI_PROVIDER: "bedrock",
    });

    expect(moduleRef.get(DOCUMENT_AI_PROVIDER)).toBeInstanceOf(BedrockDocumentAiProvider);

    await moduleRef.close();
  });

  it("resolves QUEUE_PROVIDER=local-fs to the filesystem-backed dev queue (Part 17's cross-process round trip)", async () => {
    const moduleRef = await buildModule({
      STORAGE_PROVIDER: "local",
      QUEUE_PROVIDER: "local-fs",
      OTP_PROVIDER: "mock",
      WHATSAPP_PROVIDER: "console",
      PUSH_PROVIDER: "console",
      LOCAL_QUEUE_ROOT: os.tmpdir(),
    });

    expect(moduleRef.get(QUEUE_PROVIDER)).toBeInstanceOf(FileSystemQueueProvider);

    await moduleRef.close();
  });

  it("resolves every interface token to its real-vendor implementation once the env switch says so", async () => {
    const moduleRef = await buildModule({
      STORAGE_PROVIDER: "r2",
      QUEUE_PROVIDER: "postgres",
      OTP_PROVIDER: "http",
      WHATSAPP_PROVIDER: "http",
      PUSH_PROVIDER: "fcm-apns",
    });

    expect(moduleRef.get(STORAGE_PROVIDER)).toBeInstanceOf(CloudflareR2Provider);
    expect(moduleRef.get(QUEUE_PROVIDER)).toBeInstanceOf(PostgresQueueProvider);
    expect(moduleRef.get(OTP_PROVIDER)).toBeInstanceOf(ConfigurableHttpOTPProvider);
    expect(moduleRef.get(WHATSAPP_PROVIDER)).toBeInstanceOf(ConfigurableHttpWhatsAppProvider);
    expect(moduleRef.get(PUSH_PROVIDER)).toBeInstanceOf(FcmApnsPushProvider);

    await moduleRef.close();
  });

  it("smoke-tests each dev provider through the resolved token end-to-end", async () => {
    const moduleRef = await buildModule({
      STORAGE_PROVIDER: "local",
      QUEUE_PROVIDER: "local",
      OTP_PROVIDER: "mock",
      WHATSAPP_PROVIDER: "console",
      PUSH_PROVIDER: "console",
      LOCAL_STORAGE_ROOT: os.tmpdir(),
      NODE_ENV: "development",
    });

    // Each call below exercises the real dev implementation once, through
    // the same DI token business code would inject — not the concrete class
    // imported directly, closing the loop on "the abstraction actually works".
    await expect(
      moduleRef.get(STORAGE_PROVIDER).upload({ key: `smoke-${Date.now()}.txt`, body: Buffer.from("x"), contentType: "text/plain" }),
    ).resolves.toBeDefined();
    await expect(moduleRef.get(QUEUE_PROVIDER).enqueue("smoke.topic", { ok: true })).resolves.toBeUndefined();

    const consoleSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
    await expect(moduleRef.get(OTP_PROVIDER).sendOTP("+919876543210", "000000")).resolves.toBeUndefined();
    consoleSpy.mockRestore();

    await expect(moduleRef.get(WHATSAPP_PROVIDER).sendMessage({ to: "+919876543210", text: "hi" })).resolves.toBeDefined();
    await expect(
      moduleRef.get(PUSH_PROVIDER).send({ deviceToken: "t", platform: "ios", title: "t", body: "b" }),
    ).resolves.toMatchObject({ success: true });

    await moduleRef.close();
  });
});
