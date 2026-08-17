import { Inject, Injectable, NotImplementedException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import { STORAGE_PROVIDER, type StorageProvider } from "../providers/storage/storage-provider.interface";
import { QUEUE_PROVIDER, type QueueProvider } from "../providers/queue/queue-provider.interface";

/// Part 1: wiring only. Real implementation (Part 15) runs the full
/// validate → quarantine → enqueue-scan pipeline (spec §19-23):
/// MIME allowlist, magic-byte check, size/dimension/page-count limits, content
/// hash, write to quarantine/ prefix, enqueue document.scan.requested — and
/// never trusts a client-supplied MIME type or account ID.
@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    @Inject(QUEUE_PROVIDER) private readonly queue: QueueProvider,
  ) {}

  async findAllForAccount(_accountId: string) {
    throw new NotImplementedException("Document listing lands in Part 15.");
  }

  async findOneForAccount(_accountId: string, _documentId: string) {
    throw new NotImplementedException("Document detail/status lands in Part 15.");
  }

  async upload(_accountId: string, _file: { buffer: Buffer; originalname: string; mimetype: string }) {
    throw new NotImplementedException("Document upload lands in Part 15.");
  }
}
