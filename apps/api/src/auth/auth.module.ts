import { Module } from "@nestjs/common";
import { ProvidersModule } from "../providers/providers.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { OtpChallengeService } from "./otp/otp-challenge.service";
import { AuthTokenService } from "./token/auth-token.service";
import { LocalTokenService } from "./token/local-token.service";
import { Auth0ManagementClient } from "./token/auth0-management.client";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";

@Module({
  imports: [ProvidersModule],
  controllers: [AuthController],
  providers: [AuthService, OtpChallengeService, AuthTokenService, LocalTokenService, Auth0ManagementClient, JwtAuthGuard],
  // AuthTokenService + JwtAuthGuard are consumed by app.module.ts's global
  // APP_GUARD registration, and will be needed again once admin auth
  // (Part 29) has its own guard to build on the same token verification.
  exports: [AuthService, AuthTokenService, OtpChallengeService, JwtAuthGuard],
})
export class AuthModule {}
