import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsInt, IsOptional, IsPositive, IsString, IsUUID, Length, Matches } from "class-validator";

/// Brief §5 stage 1/2: the phone computes the file's SHA-256 before ever
/// asking for an upload URL — this DTO is that request. Declared
/// metadata (mimeType/sizeBytes/pageCount) is a pre-check only; confirmUpload()
/// re-derives and enforces the real values from the actual bytes once the
/// direct-to-blob PUT completes (never trust client-declared metadata, same
/// discipline as DocumentValidationService for the legacy path).
export class RequestUploadDto {
  @ApiProperty({ description: "SHA-256 hex digest of the file, computed on-device", example: "a".repeat(64) })
  @IsString()
  @Length(64, 64)
  @Matches(/^[0-9a-f]{64}$/, { message: "contentHash must be a lowercase SHA-256 hex digest" })
  contentHash!: string;

  @ApiProperty()
  @IsString()
  @Length(1, 255)
  originalFilename!: string;

  @ApiProperty({ enum: ["application/pdf", "image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"] })
  @IsIn(["application/pdf", "image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"])
  mimeType!: string;

  @ApiProperty()
  @IsInt()
  @IsPositive()
  sizeBytes!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @IsPositive()
  pageCount?: number;

  // D24: optional child picker on the upload screen — never sent to Claude,
  // only used to pre-fill child-matching; the model never sees it.
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  childIdHint?: string;
}
