import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { Public } from "./decorators/public.decorator";
import { AuthService } from "./auth.service";
import { RequestOtpDto } from "./dto/request-otp.dto";
import { RequestOtpResponseDto } from "./dto/request-otp-response.dto";
import { VerifyOtpDto } from "./dto/verify-otp.dto";
import { RefreshTokenDto } from "./dto/refresh-token.dto";
import { TokenResponseDto } from "./dto/token-response.dto";
import { GoogleAuthDto } from "./dto/google-auth.dto";
import { GoogleAuthResponseDto } from "./dto/google-auth-response.dto";
import { CompleteGoogleSignupDto } from "./dto/complete-google-signup.dto";

@ApiTags("auth")
@Controller({ path: "auth", version: "1" })
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // Tighter than the app-wide default (spec §52, Part 30 hardening) — these
  // two routes are unauthenticated by construction (@Public(), no session
  // exists yet) and each dispatches a real SMS/email send, so they're the
  // one place in the API a stranger with no account can cheaply cost this
  // app real vendor spend or spam a phone number/inbox they don't own.
  // OTP_MAX_ATTEMPTS (already 5, at the challenge level) is the guard
  // against *guessing* a code; this is the guard against *requesting*
  // or *attempting* too many in the first place.
  @Public()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post("otp/request")
  @HttpCode(HttpStatus.ACCEPTED)
  requestOtp(@Body() dto: RequestOtpDto): Promise<RequestOtpResponseDto> {
    return this.authService.requestOtp(dto);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("otp/verify")
  @HttpCode(HttpStatus.OK)
  verifyOtp(@Body() dto: VerifyOtpDto): Promise<TokenResponseDto> {
    return this.authService.verifyOtp(dto);
  }

  @Public()
  @Post("token/refresh")
  @HttpCode(HttpStatus.OK)
  refreshToken(@Body() dto: RefreshTokenDto): Promise<TokenResponseDto> {
    return this.authService.refreshToken(dto);
  }

  @Public()
  @Post("social/google")
  @HttpCode(HttpStatus.OK)
  loginWithGoogle(@Body() dto: GoogleAuthDto): Promise<GoogleAuthResponseDto> {
    return this.authService.loginWithGoogle(dto);
  }

  @Public()
  @Post("social/google/complete")
  @HttpCode(HttpStatus.OK)
  completeGoogleSignup(@Body() dto: CompleteGoogleSignupDto): Promise<TokenResponseDto> {
    return this.authService.completeGoogleSignup(dto);
  }
}
