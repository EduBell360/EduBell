import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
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

  @Public()
  @Post("otp/request")
  @HttpCode(HttpStatus.ACCEPTED)
  requestOtp(@Body() dto: RequestOtpDto): Promise<RequestOtpResponseDto> {
    return this.authService.requestOtp(dto);
  }

  @Public()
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
