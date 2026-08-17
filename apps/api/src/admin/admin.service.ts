import { Injectable, NotImplementedException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";

/// Part 1: wiring only. Real implementation (Part 29) is a one-page aggregate
/// dashboard backing service — spec §45 explicitly forbids ever surfacing
/// parent phone numbers, child names, or raw documents here.
@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboardMetrics() {
    throw new NotImplementedException("Admin dashboard metrics land in Part 29.");
  }
}
