import { Module } from "@nestjs/common";
import { EventHistoryController } from "./event-history.controller";
import { EventHistoryService } from "./event-history.service";

@Module({
  controllers: [EventHistoryController],
  providers: [EventHistoryService],
  exports: [EventHistoryService],
})
export class EventHistoryModule {}
