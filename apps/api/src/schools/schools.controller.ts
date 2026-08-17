import { Body, Controller, Get, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { SchoolsService } from "./schools.service";
import { CreateSchoolDto } from "./dto/create-school.dto";
import { SchoolResponseDto } from "./dto/school-response.dto";

@ApiTags("schools")
@ApiBearerAuth()
@Controller({ path: "schools", version: "1" })
export class SchoolsController {
  constructor(private readonly schoolsService: SchoolsService) {}

  @Get()
  @ApiOkResponse({ type: SchoolResponseDto, isArray: true })
  findAll(): Promise<SchoolResponseDto[]> {
    return this.schoolsService.findAll();
  }

  @Post()
  @ApiOkResponse({ type: SchoolResponseDto })
  create(@Body() dto: CreateSchoolDto): Promise<SchoolResponseDto> {
    return this.schoolsService.create(dto);
  }
}
