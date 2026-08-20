import type { INestApplication } from "@nestjs/common";
import request from "supertest";

/// Registration + OTP (spec §61 #1-2) as one reusable step for every other
/// flow that just needs a signed-in account to act as — the flows that
/// specifically test registration/OTP behavior itself live in their own
/// describe block and don't use this helper.
export async function registerAndLogin(
  app: INestApplication,
  otpCodes: Map<string, string>,
  phoneNumber: string,
  email: string,
): Promise<{ accessToken: string }> {
  await request(app.getHttpServer()).post("/api/v1/auth/otp/request").send({ phoneNumber, email }).expect(202);
  return verifyAlreadyRequestedOtp(app, otpCodes, phoneNumber, email);
}

/// For a flow that already exercised `/auth/otp/request` as its own
/// assertion step (see "Registration & OTP" in critical-flows.e2e-spec.ts)
/// — re-requesting here would needlessly spend another hit against that
/// route's own tight rate limit (Part 30 hardening: 3/min, since it's the
/// one unauthenticated route that dispatches a real SMS/email per call).
export async function verifyAlreadyRequestedOtp(
  app: INestApplication,
  otpCodes: Map<string, string>,
  phoneNumber: string,
  email: string,
): Promise<{ accessToken: string }> {
  const code = otpCodes.get(phoneNumber);
  if (!code) throw new Error(`No OTP code captured for ${phoneNumber}`);

  const verifyResponse = await request(app.getHttpServer())
    .post("/api/v1/auth/otp/verify")
    .send({ phoneNumber, email, code, firstName: "Test", lastName: "Parent" })
    .expect(200);

  return { accessToken: verifyResponse.body.accessToken };
}
