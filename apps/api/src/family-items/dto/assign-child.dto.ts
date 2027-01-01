import { ApiProperty } from "@nestjs/swagger";
import { ArrayMaxSize, ArrayNotEmpty, IsUUID } from "class-validator";

/// Review screen's "select several events, set one child" action.
export class AssignChildDto {
  @ApiProperty({ type: [String], format: "uuid" })
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @IsUUID(undefined, { each: true })
  itemIds!: string[];

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  childId!: string;
}
