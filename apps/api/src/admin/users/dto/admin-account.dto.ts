import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsDateString, IsEnum, IsOptional, IsString, MinLength } from "class-validator";
import { AccountStatus } from "@edubell/shared-types";
import { PaginationQueryDto } from "../../dto/pagination.dto";

/// Masked-by-default (spec §47/§52 PII separation) — a raw phoneNumber/email
/// never appears here. See AdminAccountPiiDto for the one, explicitly
/// audited, route that returns the unmasked fields.
export class AdminAccountSummaryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "+9198******78" })
  maskedPhone!: string;

  @ApiProperty({ example: "v***@athaca.com" })
  maskedEmail!: string;

  @ApiPropertyOptional({ nullable: true })
  displayName!: string | null;

  @ApiProperty({ enum: AccountStatus })
  status!: AccountStatus;

  @ApiProperty()
  childCount!: number;

  @ApiProperty()
  createdAt!: Date;
}

/// Adds the denormalized current-suspension cache (schema.prisma's Account
/// model doc comment) — the full history of every status change lives in
/// AuditLog, not here.
export class AdminAccountDetailDto extends AdminAccountSummaryDto {
  @ApiPropertyOptional({ nullable: true })
  statusReason!: string | null;

  @ApiPropertyOptional({ nullable: true })
  statusUpdatedAt!: Date | null;
}

/// Only reachable via AdminUsersService.revealPii, which always writes an
/// ADMIN_VIEWED_PII audit row before returning this — never blended into
/// the default summary/detail fetch.
export class AdminAccountPiiDto {
  @ApiProperty()
  phoneNumber!: string;

  @ApiProperty()
  email!: string;

  @ApiPropertyOptional({ nullable: true })
  displayName!: string | null;
}

export class AdminAccountSearchQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: AccountStatus })
  @IsOptional()
  @IsEnum(AccountStatus)
  status?: AccountStatus;

  /// Matched against Account.displayName — see AdminUsersService's
  /// searchAccountIdsByDisplayName for why this is a raw query rather than
  /// Prisma's contains/insensitive.
  @ApiPropertyOptional({ example: "Priya" })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ example: "2026-01-01T00:00:00.000Z" })
  @IsOptional()
  @IsDateString()
  createdFrom?: string;

  @ApiPropertyOptional({ example: "2026-12-31T23:59:59.000Z" })
  @IsOptional()
  @IsDateString()
  createdTo?: string;
}

/// Suspend requires a human-readable reason (min length matches other
/// free-text justification fields in this codebase) — reactivate takes no
/// body; there's nothing to justify beyond "lifting the suspension".
export class SuspendAccountDto {
  @ApiProperty({ minLength: 5, example: "Repeated fraudulent document uploads." })
  @IsString()
  @MinLength(5)
  reason!: string;
}
