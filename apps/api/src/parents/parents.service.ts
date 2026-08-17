import { Injectable, NotImplementedException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import type { UpdateParentDto } from "./dto/update-parent.dto";

/// Part 1: wiring only. Real implementation (spec §51, Part 6) always scopes
/// to the authenticated account's own ID — never a client-supplied one
/// (Business Rule 14).
@Injectable()
export class ParentsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSelf(_accountId: string) {
    throw new NotImplementedException("Parent profile read lands in Part 6.");
  }

  async updateSelf(_accountId: string, _dto: UpdateParentDto) {
    throw new NotImplementedException("Parent profile update lands in Part 6.");
  }
}
