import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsEmail, IsOptional, IsString, Length } from "class-validator";
import { FamilyRelation } from "@edubell/shared-types";

export class InviteAdultDto {
  @ApiProperty({ example: "rahul@example.com" })
  @IsEmail()
  email!: string;
}

export class AcceptInvitationDto {
  @ApiPropertyOptional({ example: "123456", description: "Needed when the invitation says needsCode" })
  @IsOptional()
  @IsString()
  @Length(4, 8)
  code?: string;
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

  @ApiProperty({ nullable: true, description: "Why this account can't join right now, if it can't" })
  blockedReason!: string | null;
}
