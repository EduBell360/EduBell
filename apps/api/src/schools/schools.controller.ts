import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../admin/guards/admin.guard";
import { SchoolsService } from "./schools.service";
import { CreateSchoolDto } from "./dto/create-school.dto";
import { SchoolResponseDto } from "./dto/school-response.dto";

/// Part 30 authorization re-audit finding: `create()` had no guard beyond
/// the global JwtAuthGuard, meaning any signed-in parent could write to the
/// shared schools reference table (spec §14 — this data is deliberately
/// minimal and never drives business logic, but it's still shared,
/// unscoped state that no single parent should be able to pollute).
/// `findAll()` deliberately stays open to any authenticated parent — it's
/// non-PII shared reference data a parent legitimately needs to read
/// when picking a school for a child (Business Rule 14 ownership-scoping
/// doesn't apply here; there's no "owner" to scope by).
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
  @UseGuards(AdminGuard)
  @ApiOkResponse({ type: SchoolResponseDto })
  create(@Body() dto: CreateSchoolDto): Promise<SchoolResponseDto> {
    return this.schoolsService.create(dto);
  }
}
