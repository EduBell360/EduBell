import { Module } from "@nestjs/common";
import { AppConfigModule } from "../config/app-config.module";
import { ProvidersModule } from "../providers/providers.module";
import { InternalQueueController } from "./internal-queue.controller";
import { InternalWorkerAuthGuard } from "./internal-worker-auth.guard";

/// The Python worker's HTTP polling surface for its two worker-bound
/// queues (cost-reduction cutover off Azure Service Bus) — see
/// InternalQueueController's doc comment.
@Module({
  imports: [AppConfigModule, ProvidersModule],
  controllers: [InternalQueueController],
  providers: [InternalWorkerAuthGuard],
})
export class InternalQueueModule {}
