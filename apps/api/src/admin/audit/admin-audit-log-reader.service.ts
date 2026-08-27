import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service";
import type { Paginated } from "../dto/pagination.dto";
import type { AdminAuditLogEntryDto, AdminAuditLogSearchQueryDto } from "./dto/admin-audit-log-entry.dto";

/// Deliberately separate from the write-only AuditLogService (see its own
/// doc-comment: "never read from here on any request-serving path") — this
/// is the one place in the codebase that reads AuditLog rows on a
/// request-serving path, and it exists purely for the admin console's own
/// Admin & Audit screen.
@Injectable()
export class AdminAuditLogReaderService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: AdminAuditLogSearchQueryDto): Promise<Paginated<AdminAuditLogEntryDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Record<string, unknown> = {};
    if (query.actorType) where.actorType = query.actorType;
    if (query.actorId) where.actorId = query.actorId;
    if (query.action) where.action = query.action;
    if (query.entityType) where.entityType = query.entityType;
    if (query.entityId) where.entityId = query.entityId;
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gt: new Date(query.from) } : {}),
        ...(query.to ? { lt: new Date(query.to) } : {}),
      };
    }

    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        actorType: row.actorType,
        actorId: row.actorId,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        metadata: row.metadata as Record<string, unknown>,
        createdAt: row.createdAt,
      })),
      total,
      page,
      pageSize,
    };
  }
}
