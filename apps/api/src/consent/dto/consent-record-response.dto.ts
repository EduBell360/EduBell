import { ApiProperty } from "@nestjs/swagger";

export class ConsentRecordResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  consentType!: string;

  @ApiProperty()
  version!: string;

  @ApiProperty()
  purpose!: string;

  @ApiProperty({ enum: ["GRANTED", "WITHDRAWN"] })
  status!: "GRANTED" | "WITHDRAWN";

  @ApiProperty()
  grantedAt!: Date;

  @ApiProperty({ nullable: true })
  withdrawnAt!: Date | null;
}
