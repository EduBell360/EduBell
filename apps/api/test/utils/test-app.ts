import "reflect-metadata";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/bootstrap";
import { OTP_PROVIDER, type OTPProvider } from "../../src/providers/otp/otp-provider.interface";
import { EMAIL_PROVIDER, type EmailProvider } from "../../src/providers/email/email-provider.interface";
import { STORAGE_PROVIDER, type StorageProvider } from "../../src/providers/storage/storage-provider.interface";
import {
  DOCUMENT_AI_PROVIDER,
  type DocumentAIProvider,
  type DocumentExtractionResponse,
} from "../../src/providers/ai/document-ai-provider.interface";

export interface TestApp {
  app: INestApplication;
  /// Keyed by phone number and by email — captured straight from the DI-overridden
  /// providers rather than scraped from log output, so a test never
  /// depends on log formatting. A new account's code goes only to the email.
  otpCodes: Map<string, string>;
  /// FIFO queue backing the DOCUMENT_AI_PROVIDER override — UploadExtractionListener
  /// calls `extract()` exactly once per upload (as long as the queued
  /// response's confidence stays at/above EXTRACTION_CONFIDENCE_ESCALATION_MIN
  /// and needs_escalation_reason is null, see extraction-orchestrator.ts),
  /// so a test pushes one canned response per upload it's about to confirm/
  /// paste-text, in the order those uploads will be processed.
  queueAiExtraction: (response: DocumentExtractionResponse) => void;
  close: () => Promise<void>;
}

/// Boots a real NestJS app — real Postgres (docker compose), real guards/
/// pipes/filters/rate-limiting via configureApp() (the exact same function
/// main.ts uses, so an e2e test exercises production security posture, not
/// an approximation of it) — with every external vendor still mock/local/
/// console (see jest-e2e-setup.ts). This is genuinely closer to
/// production than the FakePrismaService-backed unit tests elsewhere in
/// this repo; those remain the fast, no-live-DB default for testing
/// business logic in isolation, and this harness is reserved for the
/// spec §61 critical end-to-end flows that specifically need to prove the
/// real HTTP-to-Postgres round trip.
export async function createTestApp(): Promise<TestApp> {
  const otpCodes = new Map<string, string>();
  const testOtpProvider: OTPProvider = {
    sendOTP: async (phoneNumber, code) => {
      otpCodes.set(phoneNumber, code);
    },
  };

  const testEmailProvider: EmailProvider = {
    sendMessage: async ({ to, text }) => {
      const code = /^\d{6}$/m.exec(text);
      if (code) otpCodes.set(to, code[0]);
      return {};
    },
  };

  const aiExtractionQueue: DocumentExtractionResponse[] = [];
  const testAiProvider: DocumentAIProvider = {
    extract: async () => {
      const next = aiExtractionQueue.shift();
      if (!next) throw new Error("No canned AI extraction response queued — call queueAiExtraction() before confirming/pasting this upload.");
      return next;
    },
  };

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(OTP_PROVIDER)
    .useValue(testOtpProvider)
    .overrideProvider(EMAIL_PROVIDER)
    .useValue(testEmailProvider)
    .overrideProvider(DOCUMENT_AI_PROVIDER)
    .useValue(testAiProvider)
    .compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();

  return {
    app,
    otpCodes,
    queueAiExtraction: (response) => aiExtractionQueue.push(response),
    close: () => app.close(),
  };
}

/// Simulates the phone's direct-to-blob PUT against a `local-signed://`
/// pseudo-URL (LocalDiskStorageProvider.getSignedUrl) by resolving the real
/// StorageProvider from the test app's DI container and writing the bytes
/// straight to the key the URL encodes — there is no real HTTP endpoint to
/// PUT against in dev/test (see that provider's own doc comment).
export async function putViaSignedUrl(app: INestApplication, uploadUrl: string, body: Buffer, contentType: string): Promise<void> {
  const match = /^local-signed:\/\/([^?]+)\?/.exec(uploadUrl);
  if (!match) throw new Error(`Not a local-signed:// upload URL: ${uploadUrl}`);
  const key = decodeURIComponent(match[1]);
  const storage = app.get<StorageProvider>(STORAGE_PROVIDER);
  await storage.upload({ key, body, contentType });
}

/// A fresh, collision-free E.164 Indian mobile number per test run — real
/// timestamps are fine here (unlike Workflow scripts), this is ordinary
/// Jest test code.
export function uniquePhoneNumber(): string {
  const suffix = Date.now().toString().slice(-10);
  return `+91${suffix}`;
}

export function uniqueEmail(label: string): string {
  return `${label}-${Date.now()}@example.com`;
}
