import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsDateString, IsIn, IsOptional, IsString } from "class-validator";
import { PaginationQueryDto } from "../../dto/pagination.dto";

export class AdminAuditLogEntryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "ADMIN" })
  actorType!: string;

  @ApiPropertyOptional({ nullable: true })
  actorId!: string | null;

  @ApiProperty({ example: "ADMIN_SUSPENDED_ACCOUNT" })
  action!: string;

  @ApiProperty({ example: "Account" })
  entityType!: string;

  @ApiPropertyOptional({ nullable: true })
  entityId!: string | null;

  @ApiProperty({ type: Object })
  metadata!: Record<string, unknown>;

  @ApiProperty()
  createdAt!: Date;
}

export class AdminAuditLogSearchQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ["PARENT", "SYSTEM", "ADMIN"] })
  @IsOptional()
  @IsIn(["PARENT", "SYSTEM", "ADMIN"])
  actorType?: "PARENT" | "SYSTEM" | "ADMIN";

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  actorId?: string;

  @ApiPropertyOptional({ example: "ADMIN_SUSPENDED_ACCOUNT" })
  @IsOptional()
  @IsString()
  action?: string;

  @ApiPropertyOptional({ example: "Account" })
  @IsOptional()
  @IsString()
  entityType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  entityId?: string;

  @ApiPropertyOptional({ example: "2026-01-01T00:00:00.000Z" })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ example: "2026-12-31T23:59:59.000Z" })
  @IsOptional()
  @IsDateString()
  to?: string;
}
