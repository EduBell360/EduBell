import { ApiProperty } from "@nestjs/swagger";
import { IsE164PhoneNumber } from "@edubell/validation";

export class RequestOtpDto {
  @ApiProperty({ example: "+919876543210" })
  @IsE164PhoneNumber()
  phoneNumber!: string;
}
