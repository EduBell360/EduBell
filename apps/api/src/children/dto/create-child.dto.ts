import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsDateString, IsOptional, IsString, IsUUID, MaxLength } from "class-validator";

export class CreateChildDto {
  @ApiProperty({ example: "Riya" })
  @IsString()
  @MaxLength(100)
  firstName!: string;

  @ApiPropertyOptional({ example: "Sharma" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional({ example: "2015-06-12" })
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional({ example: "Grade 5" })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  grade?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  schoolId?: string;

  /// Free-text school name — plain text for now, deliberately independent
  /// of schoolId (a real school search/picker is still out of scope).
  @ApiPropertyOptional({ example: "Delhi Public School" })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  schoolName?: string;
}
