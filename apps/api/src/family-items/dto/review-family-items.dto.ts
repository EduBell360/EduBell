import { ApiProperty } from "@nestjs/swagger";
import { ArrayMaxSize, ArrayNotEmpty, IsIn, IsUUID } from "class-validator";

/// Review screen's approve/reject, for one event or all of them.
export class ReviewFamilyItemsDto {
  @ApiProperty({ type: [String], format: "uuid" })
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @IsUUID(undefined, { each: true })
  itemIds!: string[];

  @ApiProperty({ enum: ["approve", "reject"] })
  @IsIn(["approve", "reject"])
  decision!: "approve" | "reject";
}
