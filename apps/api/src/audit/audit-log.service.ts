import { Injectable, Logger } from "@nestjs/common";
import type { Prisma } from "@edubell/database";
import { PrismaService } from "../database/prisma.service";

export interface RecordAuditLogParams {
  actorType: "PARENT" | "SYSTEM" | "ADMIN";
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

/// Thin write-side wrapper around the `AuditLog` table (spec §52-53, Part 2
/// schema) — deliberately generic/polymorphic (entityType + entityId)
/// rather than one table per entity, since audit needs cut across every
/// module. Never read from here on any request-serving path; this is
/// append-only, write-and-forget audit trail, not a source of truth for
/// application behavior.
///
/// A failure to write an audit row must never fail the operation being
/// audited (e.g. an account deletion succeeding is more important than its
/// own audit trail) — logged and swallowed, matching how EventHistoryService
/// treats its own record-keeping as best-effort infrastructure.
@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(params: RecordAuditLogParams): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorType: params.actorType,
          actorId: params.actorId ?? null,
          action: params.action,
          entityType: params.entityType,
          entityId: params.entityId ?? null,
          metadata: (params.metadata ?? {}) as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      this.logger.error(`Failed to write audit log for action "${params.action}" on ${params.entityType}: ${error}`);
    }
  }
}
