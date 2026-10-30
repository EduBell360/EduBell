import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import type { CreateChildDto } from "./dto/create-child.dto";
import type { UpdateChildDto } from "./dto/update-child.dto";
import type { ChildResponseDto } from "./dto/child-response.dto";

interface ChildRow {
  id: string;
  accountId: string;
  firstName: string;
  lastName: string | null;
  dateOfBirth: Date | null;
  grade: string | null;
  schoolId: string | null;
  schoolName: string | null;
  status: string;
  createdAt: Date;
}

/// Every method is scoped to the server-resolved accountId (Business Rule
/// 14, spec §48) — there is no "find child by id" that skips the ownership
/// check, so a controller can't accidentally leak one parent's children to
/// another (spec §48: "A parent may access ONLY...").
@Injectable()
export class ChildrenService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllForAccount(accountId: string): Promise<ChildResponseDto[]> {
    const children = await this.prisma.child.findMany({
      where: { accountId, deletedAt: null },
      orderBy: { createdAt: "asc" },
    });
    return children.map((c) => this.toResponseDto(c));
  }

  async create(accountId: string, dto: CreateChildDto): Promise<ChildResponseDto> {
    if (dto.schoolId) {
      await this.assertSchoolExists(dto.schoolId);
    }

    const child = await this.prisma.child.create({
      data: {
        accountId,
        firstName: dto.firstName,
        lastName: dto.lastName ?? null,
        dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : null,
        grade: dto.grade ?? null,
        schoolId: dto.schoolId ?? null,
        schoolName: dto.schoolName ?? null,
        status: "ACTIVE",
        deletedAt: null,
      },
    });
    return this.toResponseDto(child);
  }

  async update(accountId: string, childId: string, dto: UpdateChildDto): Promise<ChildResponseDto> {
    const existing = await this.findOwned(accountId, childId);

    if (dto.schoolId) {
      await this.assertSchoolExists(dto.schoolId);
    }

    const data: Record<string, unknown> = {};
    if (dto.firstName !== undefined) data.firstName = dto.firstName;
    if (dto.lastName !== undefined) data.lastName = dto.lastName;
    if (dto.dateOfBirth !== undefined) data.dateOfBirth = new Date(dto.dateOfBirth);
    if (dto.grade !== undefined) data.grade = dto.grade;
    if (dto.schoolId !== undefined) data.schoolId = dto.schoolId;
    if (dto.schoolName !== undefined) data.schoolName = dto.schoolName;

    const updated = await this.prisma.child.update({ where: { id: existing.id }, data });
    return this.toResponseDto(updated);
  }

  /// Soft delete only (status=ARCHIVED + deletedAt) — never a hard delete.
  /// Child→Event is a required, cascading FK (Business Rule 1); hard-deleting
  /// a child would silently destroy that child's entire event history, which
  /// a parent removing a child from the app has no reason to expect.
  async remove(accountId: string, childId: string): Promise<void> {
    const existing = await this.findOwned(accountId, childId);
    await this.prisma.child.update({
      where: { id: existing.id },
      data: { status: "ARCHIVED", deletedAt: new Date() },
    });
  }

  /// Soft-deletes every active child on the account in one pass — used only
  /// by account deletion (spec §47 "account/data deletion architecture"),
  /// never exposed as its own endpoint. Same per-row soft delete as
  /// `remove()`, just without the single-child ownership lookup.
  async removeAllForAccount(accountId: string): Promise<number> {
    const active = await this.prisma.child.findMany({ where: { accountId, deletedAt: null } });
    for (const child of active) {
      await this.prisma.child.update({ where: { id: child.id }, data: { status: "ARCHIVED", deletedAt: new Date() } });
    }
    return active.length;
  }

  /// Looks a child up scoped to accountId and throws NotFoundException (not
  /// ForbiddenException) for a child that belongs to someone else — matching
  /// "not found" rather than "forbidden" avoids confirming to a caller that
  /// the id exists at all under a different account.
  private async findOwned(accountId: string, childId: string): Promise<ChildRow> {
    const child = await this.prisma.child.findUnique({ where: { id: childId } });
    if (!child || child.accountId !== accountId || child.deletedAt) {
      throw new NotFoundException("Child not found.");
    }
    return child;
  }

  private async assertSchoolExists(schoolId: string): Promise<void> {
    const school = await this.prisma.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw new BadRequestException("schoolId does not reference an existing school.");
    }
  }

  private toResponseDto(child: ChildRow): ChildResponseDto {
    return {
      id: child.id,
      firstName: child.firstName,
      lastName: child.lastName,
      dateOfBirth: child.dateOfBirth,
      grade: child.grade,
      schoolId: child.schoolId,
      schoolName: child.schoolName,
      status: child.status as ChildResponseDto["status"],
      createdAt: child.createdAt,
    };
  }
}
