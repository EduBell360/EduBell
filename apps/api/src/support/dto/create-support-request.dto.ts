import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsString, MaxLength } from "class-validator";

export class CreateSupportRequestDto {
  /// "Existing or alternate email" — the contact email the parent wants a
  /// reply sent to; deliberately a client-supplied field rather than always
  /// using the signed-in account's own registered email (AccountContext.email),
  /// since a parent may want support to reply somewhere else entirely.
  @ApiProperty({ example: "parent@example.com" })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: "The app crashes when I try to add a new child.", maxLength: 600 })
  @IsString()
  @MaxLength(600)
  description!: string;
}
