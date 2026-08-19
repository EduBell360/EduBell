import { ApiProperty } from "@nestjs/swagger";
import { IsNotEmpty, IsString, MaxLength } from "class-validator";

/// `consentType`/`purpose` are deliberately free-form strings, not a fixed
/// enum (spec §47: "Create a flexible architecture so detailed compliance
/// requirements can be strengthened later" — a new consent purpose should
/// never need a migration). This is the technical foundation only; this
/// repo does not invent the actual legal policy text (spec §47).
export class GrantConsentDto {
  @ApiProperty({ example: "PRIVACY_POLICY", description: "Caller-defined consent category, e.g. PRIVACY_POLICY, DOCUMENT_AI_PROCESSING." })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  consentType!: string;

  @ApiProperty({ example: "2026-08-01", description: "Version identifier of the policy/notice being consented to." })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  version!: string;

  @ApiProperty({ example: "Allow uploaded documents to be processed by an AI/OCR pipeline to extract events." })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  purpose!: string;
}
