import { ApiProperty } from "@nestjs/swagger";
import { IsString, Length } from "class-validator";
import { IsE164PhoneNumber } from "@edubell/validation";

export class VerifyOtpDto {
  @ApiProperty({ example: "+919876543210" })
  @IsE164PhoneNumber()
  phoneNumber!: string;

  @ApiProperty({ example: "123456" })
  @IsString()
  @Length(4, 8)
  code!: string;
}
