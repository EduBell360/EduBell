import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsDefined, IsOptional, IsString } from "class-validator";

/// Configuration (Phase 6, Module 10 — explicitly lowest priority, kept
/// lightweight per the plan). Mirrors the SystemConfig table directly —
/// there's no masking/PII concern here (spec §47/§52 don't apply to
/// operational config), so unlike Users & Children this DTO is a near-
/// verbatim projection of the Prisma row.
export class AdminSystemConfigEntryDto {
  @ApiProperty({ example: "confidence.autoAcceptMin" })
  key!: string;

  /// Arbitrary JSON — SystemConfig.value has no fixed shape across keys
  /// (spec doesn't constrain it), so this is intentionally `unknown` rather
  /// than a narrower type, matching how other free-form JSON columns in this
  /// codebase (AuditLog.metadata, NotificationJob.payloadSnapshot) are
  /// represented at the boundary.
  @ApiProperty({ type: "object", additionalProperties: true, example: 0.85 })
  value!: unknown;

  @ApiPropertyOptional({ nullable: true, example: "Minimum confidence score for auto-accepting an extracted event." })
  description!: string | null;

  @ApiPropertyOptional({ nullable: true })
  updatedBy!: string | null;

  @ApiProperty()
  updatedAt!: Date;
}

/// Request body for PUT /admin/config/:key. `value` is validated only with
/// @IsDefined() (not undefined/missing) rather than a narrower type check —
/// see AdminSystemConfigEntryDto's doc comment on why it's arbitrary JSON;
/// any of string/number/boolean/object/array is a legitimate config value
/// depending on the key, so no single class-validator shape decorator fits.
/// (Judgment call — flagged in the phase report.)
export class UpdateSystemConfigDto {
  @ApiProperty({ type: "object", additionalProperties: true, example: 0.85 })
  @IsDefined()
  value!: unknown;

  @ApiPropertyOptional({ example: "Minimum confidence score for auto-accepting an extracted event." })
  @IsOptional()
  @IsString()
  description?: string;
}
