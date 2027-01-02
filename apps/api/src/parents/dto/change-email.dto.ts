import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsString, Length } from "class-validator";

export class RequestEmailChangeDto {
  @ApiProperty({ example: "priya@example.com" })
  @IsEmail()
  email!: string;
}

export class ConfirmEmailChangeDto extends RequestEmailChangeDto {
  @ApiProperty({ example: "123456", description: "The code sent to the new email" })
  @IsString()
  @Length(4, 8)
  code!: string;
}
