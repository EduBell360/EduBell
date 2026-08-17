import { Injectable, NotImplementedException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";

/// Part 1: wiring only. Real implementation (Part 25) supports both
/// category-level and event-level granularity (spec §43) even though the MVP
/// UI stays simple.
@Injectable()
export class PreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async getForAccount(_accountId: string) {
    throw new NotImplementedException("Notification preferences read lands in Part 25.");
  }

  async updateForAccount(_accountId: string, _updates: Record<string, unknown>) {
    throw new NotImplementedException("Notification preferences update lands in Part 25.");
  }
}
