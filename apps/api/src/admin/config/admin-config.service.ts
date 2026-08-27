import { Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma, SystemConfig as PrismaSystemConfig } from "@edubell/database";
import { PrismaService } from "../../database/prisma.service";
import { AuditLogService } from "../../audit/audit-log.service";
import type { AdminCaller } from "../users/admin-users.service";
import type { AdminSystemConfigEntryDto, UpdateSystemConfigDto } from "./dto/admin-system-config.dto";

/// Configuration (Phase 6, Module 10 — explicitly lower priority, kept
/// lightweight per the plan). CRUD surface over the already-existing but
/// previously unused SystemConfig table. Deliberately does NOT wire any
/// business-rule call site (e.g. confidence-scoring.ts's
/// CONFIDENCE_AUTO_ACCEPT_MIN/CONFIDENCE_REVIEW_MIN) to read from here —
/// that's out of scope for this pass per the plan.
@Injectable()
export class AdminConfigService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  async findAll(): Promise<AdminSystemConfigEntryDto[]> {
    const rows = await this.prisma.systemConfig.findMany({ orderBy: { key: "asc" } });
    return rows.map((row) => this.toDto(row));
  }

  async findOne(key: string): Promise<AdminSystemConfigEntryDto> {
    const row = await this.getConfigOrThrow(key);
    return this.toDto(row);
  }

  /// Upsert, not update-only: per the plan's "CRUD surface" wording, an
  /// admin can define a brand-new config key through this same endpoint
  /// rather than needing a separate create route — SystemConfig has no
  /// other write path anywhere in the app today, so gating this to
  /// "existing keys only" would leave no way to seed a first value at all.
  /// (Judgment call — flagged in the phase report.)
  async update(key: string, dto: UpdateSystemConfigDto, admin: AdminCaller): Promise<AdminSystemConfigEntryDto> {
    const existing = await this.prisma.systemConfig.findUnique({ where: { key } });
    const previousValue = existing ? existing.value : null;

    const updated = existing
      ? await this.prisma.systemConfig.update({
          where: { key },
          data: {
            value: dto.value as Prisma.InputJsonValue,
            description: dto.description ?? existing.description,
            updatedBy: admin.email,
          },
        })
      : await this.prisma.systemConfig.create({
          data: {
            key,
            value: dto.value as Prisma.InputJsonValue,
            description: dto.description ?? null,
            updatedBy: admin.email,
          },
        });

    await this.auditLog.record({
      actorType: "ADMIN",
      actorId: admin.id ?? admin.email,
      action: "ADMIN_UPDATED_SYSTEM_CONFIG",
      entityType: "SystemConfig",
      entityId: key,
      metadata: { role: admin.role, previousValue, newValue: dto.value },
    });

    return this.toDto(updated);
  }

  private async getConfigOrThrow(key: string): Promise<PrismaSystemConfig> {
    const row = await this.prisma.systemConfig.findUnique({ where: { key } });
    if (!row) throw new NotFoundException("Config key not found.");
    return row;
  }

  private toDto(row: PrismaSystemConfig): AdminSystemConfigEntryDto {
    return {
      key: row.key,
      value: row.value,
      description: row.description ?? null,
      updatedBy: row.updatedBy ?? null,
      updatedAt: row.updatedAt,
    };
  }
}
