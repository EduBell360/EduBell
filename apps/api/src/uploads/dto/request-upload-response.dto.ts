import { ApiProperty } from "@nestjs/swagger";

export class RequestUploadResponseDto {
  @ApiProperty({ format: "uuid" })
  uploadId!: string;

  @ApiProperty({ description: "Short-lived, write-only presigned PUT URL — the phone PUTs the file bytes here directly, never through the API." })
  uploadUrl!: string;

  @ApiProperty({ format: "uuid", description: "D15: shared by every upload in the same 5-minute same-family grouping window." })
  groupId!: string;

  @ApiProperty()
  expiresInSeconds!: number;

  @ApiProperty({ description: "True when this exact file was already uploaded by this family — uploadUrl is omitted and no new upload is needed." })
  alreadyUploaded!: boolean;
}
