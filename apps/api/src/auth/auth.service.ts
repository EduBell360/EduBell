import { Inject, Injectable, NotImplementedException } from "@nestjs/common";
import { OTP_PROVIDER, type OTPProvider } from "../providers/otp/otp-provider.interface";
import type { RequestOtpDto } from "./dto/request-otp.dto";
import type { VerifyOtpDto } from "./dto/verify-otp.dto";

/// Part 1: wiring only. Real OTP-challenge lifecycle (generate/hash/store in
/// otp_challenges, verify, Auth0 token issuance) is built in Part 5 per
/// Decision D1. The OTPProvider dependency is already wired so Part 5 only
/// adds business logic here, not new plumbing.
@Injectable()
export class AuthService {
  constructor(@Inject(OTP_PROVIDER) private readonly otpProvider: OTPProvider) {}

  async requestOtp(_dto: RequestOtpDto): Promise<{ status: string }> {
    throw new NotImplementedException("OTP request flow lands in Part 5.");
  }

  async verifyOtp(_dto: VerifyOtpDto): Promise<{ accessToken: string }> {
    throw new NotImplementedException("OTP verification flow lands in Part 5.");
  }
}
