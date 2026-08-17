import { Injectable, NotImplementedException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import type { CreateSchoolDto } from "./dto/create-school.dto";

/// Part 1: wiring only. Real implementation (Part 8) is deliberately minimal —
/// no school search/verification/portal/integrations in MVP (spec §14).
@Injectable()
export class SchoolsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    throw new NotImplementedException("School listing lands in Part 8.");
  }

  async create(_dto: CreateSchoolDto) {
    throw new NotImplementedException("School creation lands in Part 8.");
  }
}
