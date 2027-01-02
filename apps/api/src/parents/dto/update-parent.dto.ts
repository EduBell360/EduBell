import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsEmail, IsEnum, IsOptional, IsString, MaxLength } from "class-validator";
import { FamilyRelation } from "@edubell/shared-types";

export class UpdateParentDto {
  @ApiPropertyOptional({ example: "Priya Sharma" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  displayName?: string;

  /// What this adult is to the children. One answer for all of them.
  @ApiPropertyOptional({ enum: FamilyRelation })
  @IsOptional()
  @IsEnum(FamilyRelation)
  relation?: FamilyRelation;

  /// Accepted only when unchanged, for older app versions that always send it.
  /// A new email goes through POST /parents/me/email.
  @ApiPropertyOptional({ example: "priya@example.com" })
  @IsOptional()
  @IsEmail()
  email?: string;
}
