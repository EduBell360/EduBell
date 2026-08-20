import "reflect-metadata";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/bootstrap";
import { OTP_PROVIDER, type OTPProvider } from "../../src/providers/otp/otp-provider.interface";

export interface TestApp {
  app: INestApplication;
  /// Keyed by phone number — captured straight from the DI-overridden
  /// OTPProvider rather than scraped from log output, so a test never
  /// depends on log formatting. The shared-OTP flow (AuthService/
  /// OtpChallengeService.requestSharedChallenge) sends the exact same code
  /// to both the phone and email channel, so capturing it here is enough
  /// regardless of which identifier a given flow logs in with.
  otpCodes: Map<string, string>;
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

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(OTP_PROVIDER)
    .useValue(testOtpProvider)
    .compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();

  return { app, otpCodes, close: () => app.close() };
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
