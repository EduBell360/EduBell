import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { SchedulerRegistry } from "@nestjs/schedule";
import { CronJob } from "cron";
import { UploadStatus } from "@edubell/shared-types";
import { PrismaService } from "../database/prisma.service";
import { AppConfigService } from "../config/app-config.service";
import { STORAGE_PROVIDER, type StorageProvider } from "../providers/storage/storage-provider.interface";

const RETENTION_PURGE_CRON_NAME = "raw-retention-purge";

// Only uploads done being processed — never one still mid-flight
// (QUEUED/SCANNING/PROCESSING), which this job must never touch regardless
// of age (brief §5 stage 8 is about raw bytes no longer needed for active
// processing, not a general-purpose cleanup).
const PURGEABLE_STATUSES = [UploadStatus.COMPLETED, UploadStatus.REVIEW_REQUIRED, UploadStatus.FAILED, UploadStatus.REJECTED] as const;

/// Brief §5 stage 8.1 nightly cleanup job: "raw file older than retention
/// period? Yes: delete raw file; keep reviewed items and hashes." Distinct
/// from UploadsService.removeAllForAccount()'s account-deletion path (brief
/// §5 stage 8.2), which purges immediately rather than waiting for
/// RAW_RETENTION_DAYS — this job only ever touches still-active accounts'
/// uploads that have simply aged out.
@Injectable()
export class RetentionService implements OnModuleInit {
  private readonly logger = new Logger(RetentionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  onModuleInit(): void {
    const job = new CronJob(this.config.get("RAW_RETENTION_PURGE_CRON"), () => {
      this.purgeExpiredRawFiles().catch((error) => this.logger.error("Raw-retention purge failed", error));
    });
    this.scheduler.addCronJob(RETENTION_PURGE_CRON_NAME, job);
    job.start();
  }

  /// Keeps the Upload row, its contentHash (L1 dedup keeps working), and
  /// every family_item/extraction_run it produced — only the raw blob bytes
  /// themselves (and the quarantine copy, if one was somehow left behind)
  /// are deleted.
  async purgeExpiredRawFiles(): Promise<{ purged: number }> {
    const cutoff = new Date(Date.now() - this.config.get("RAW_RETENTION_DAYS") * 24 * 60 * 60 * 1000);
    const expired = await this.prisma.upload.findMany({
      where: {
        deletedAt: null,
        createdAt: { lt: cutoff },
        status: { in: [...PURGEABLE_STATUSES] },
        OR: [{ storageKeyProcessing: { not: null } }, { storageKeyQuarantine: { not: null } }],
      },
    });

    let purged = 0;
    for (const upload of expired) {
      for (const key of [upload.storageKeyQuarantine, upload.storageKeyProcessing] as const) {
        if (!key) continue;
        // eslint-disable-next-line no-await-in-loop -- nightly batch job, not a request-latency-sensitive path
        await this.storage.delete(key).catch((error) => {
          this.logger.warn(`Failed to delete expired raw blob ${key} for upload ${upload.id}: ${error instanceof Error ? error.message : String(error)}`);
        });
      }
      // eslint-disable-next-line no-await-in-loop
      await this.prisma.upload.update({ where: { id: upload.id }, data: { storageKeyQuarantine: null, storageKeyProcessing: null } });
      purged += 1;
    }

    if (purged > 0) this.logger.log(`Raw-retention purge: deleted raw bytes for ${purged} upload(s) older than ${this.config.get("RAW_RETENTION_DAYS")} days.`);
    return { purged };
  }
}
