import { ApiProperty } from "@nestjs/swagger";
import { IsIn, IsString, MinLength } from "class-validator";

export class RegisterDeviceTokenDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  token!: string;

  @ApiProperty({ enum: ["ios", "android"] })
  @IsIn(["ios", "android"])
  platform!: "ios" | "android";
}
