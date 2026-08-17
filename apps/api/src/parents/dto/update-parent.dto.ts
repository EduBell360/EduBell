import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, MaxLength } from "class-validator";

export class UpdateParentDto {
  @ApiPropertyOptional({ example: "Priya Sharma" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  displayName?: string;
}
