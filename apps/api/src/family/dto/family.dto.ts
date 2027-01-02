import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsArray, IsEmail, IsOptional, IsString, IsUUID, Length } from "class-validator";
import { FamilyRelation } from "@edubell/shared-types";

export class InviteAdultDto {
  @ApiProperty({ example: "rahul@example.com" })
  @IsEmail()
  email!: string;
}

export class VerifyInvitationDto {
  @ApiProperty({ example: "123456" })
  @IsString()
  @Length(4, 8)
  code!: string;
}

export class AcceptInvitationDto {
  @ApiPropertyOptional({
    format: "uuid",
    isArray: true,
    description: "Sent once the adult has seen the merge summary: which of its sameChildren they confirmed. Needed when the invitation says needsMerge",
  })
  @IsOptional()
  @IsArray()
  @IsUUID("all", { each: true })
  mergeSameChildIds?: string[];
}

export class FamilyAdultDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ nullable: true })
  displayName!: string | null;

  @ApiProperty({ enum: FamilyRelation, nullable: true })
  relation!: FamilyRelation | null;

  @ApiProperty()
  isYou!: boolean;

  @ApiProperty({ description: "The adult who started the family, and can invite and remove others" })
  isOwner!: boolean;
}

export class FamilyInviteDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  expiresAt!: Date;
}

export class FamilyDto {
  @ApiProperty({ type: FamilyAdultDto, isArray: true })
  adults!: FamilyAdultDto[];

  @ApiProperty({ type: FamilyInviteDto, isArray: true, description: "Waiting for an answer. Only the owner sees these" })
  invites!: FamilyInviteDto[];
}

/// Names only who sent it: the children are not shown until the invited adult
/// has joined.
export class FamilyInvitationDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ nullable: true })
  invitedBy!: string | null;

  @ApiProperty({ description: "Whether a code sent to the invited email is needed to join" })
  needsCode!: boolean;

  @ApiProperty({ description: "This account has data of its own, so joining merges it into the family" })
  needsMerge!: boolean;

  @ApiProperty({ nullable: true, description: "Why this account can't join right now, if it can't" })
  blockedReason!: string | null;
}

export class MergeSideDto {
  @ApiProperty({ isArray: true, type: String })
  children!: string[];

  @ApiProperty()
  events!: number;

  @ApiProperty()
  documents!: number;
}

export class SameChildDto {
  @ApiProperty({ format: "uuid", description: "The child in the signed-in adult's account" })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  dateOfBirth!: Date;
}

export class MergeSummaryDto {
  @ApiProperty({ nullable: true })
  invitedBy!: string | null;

  @ApiProperty({ type: MergeSideDto })
  yours!: MergeSideDto;

  @ApiProperty({ type: MergeSideDto })
  theirs!: MergeSideDto;

  @ApiProperty({ type: SameChildDto, isArray: true, description: "On both accounts with the same first name and date of birth" })
  sameChildren!: SameChildDto[];

  @ApiProperty({ description: "A document is still being read, so merging has to wait" })
  readingDocuments!: boolean;
}
