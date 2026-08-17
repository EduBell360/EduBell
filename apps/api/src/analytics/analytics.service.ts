import { Injectable, NotImplementedException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";

/// Part 1: wiring only. Real implementation (Part 29) reads only
/// aggregated/de-identified metrics (spec §44-45) — never raw child/parent PII.
@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getAggregateMetrics() {
    throw new NotImplementedException("Aggregate analytics land in Part 29.");
  }
}
