import { ApiProperty } from "@nestjs/swagger";
import { IsUUID } from "class-validator";

/// Brief §8/§23: "possible duplicate — merge?" — always an explicit parent
/// action, never a silent automatic merge.
export class MergeFamilyItemDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  mergeIntoId!: string;
}
