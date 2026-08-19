import { ApiProperty } from "@nestjs/swagger";
import { IsNotEmpty, IsString, MaxLength } from "class-validator";

export class WithdrawConsentDto {
  @ApiProperty({ example: "PRIVACY_POLICY" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  consentType!: string;
}
