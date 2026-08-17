import { Injectable } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import type { CreateSchoolDto } from "./dto/create-school.dto";
import type { SchoolResponseDto } from "./dto/school-response.dto";

interface SchoolRow {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  board: string | null;
}

/// Deliberately minimal (spec §14): no search/verification/portal/teacher
/// accounts/integrations. Schools are shared reference data, not scoped to
/// any account — any authenticated parent may list or add one, and school
/// data never drives business logic elsewhere (children just hold an
/// optional schoolId; events never branch on it).
@Injectable()
export class SchoolsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(): Promise<SchoolResponseDto[]> {
    const schools = await this.prisma.school.findMany({ orderBy: { name: "asc" } });
    return schools.map((s) => this.toResponseDto(s));
  }

  async create(dto: CreateSchoolDto): Promise<SchoolResponseDto> {
    const school = await this.prisma.school.create({
      data: {
        name: dto.name,
        address: dto.address ?? null,
        city: dto.city ?? null,
        state: dto.state ?? null,
        board: dto.board ?? null,
        metadata: {},
      },
    });
    return this.toResponseDto(school);
  }

  private toResponseDto(school: SchoolRow): SchoolResponseDto {
    return {
      id: school.id,
      name: school.name,
      address: school.address,
      city: school.city,
      state: school.state,
      board: school.board,
    };
  }
}
