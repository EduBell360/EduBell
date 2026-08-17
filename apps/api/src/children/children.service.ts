import { Injectable, NotImplementedException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import type { CreateChildDto } from "./dto/create-child.dto";
import type { UpdateChildDto } from "./dto/update-child.dto";

/// Part 1: wiring only. Real CRUD (Part 7) always scopes to accountId derived
/// from the authenticated principal — never a client-supplied accountId
/// (Business Rule 14 / spec §48).
@Injectable()
export class ChildrenService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllForAccount(_accountId: string) {
    throw new NotImplementedException("Children list lands in Part 7.");
  }

  async create(_accountId: string, _dto: CreateChildDto) {
    throw new NotImplementedException("Child creation lands in Part 7.");
  }

  async update(_accountId: string, _childId: string, _dto: UpdateChildDto) {
    throw new NotImplementedException("Child update lands in Part 7.");
  }

  async remove(_accountId: string, _childId: string) {
    throw new NotImplementedException("Child deletion lands in Part 7.");
  }
}
