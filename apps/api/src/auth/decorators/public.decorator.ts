import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC_KEY = "isPublic";

/// Opts a route out of the global JwtAuthGuard (see guards/jwt-auth.guard.ts).
/// Used only by the OTP request/verify endpoints — everything else requires
/// a valid session by default (secure-by-default rather than
/// remembering to guard every new controller individually).
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
