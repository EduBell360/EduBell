import { Module } from "@nestjs/common";
import { ProvidersModule } from "../providers/providers.module";
import { EventHistoryModule } from "../event-history/event-history.module";
import { EventsController } from "./events.controller";
import { EventsService } from "./events.service";

@Module({
  imports: [ProvidersModule, EventHistoryModule],
  controllers: [EventsController],
  providers: [EventsService],
  exports: [EventsService],
})
export class EventsModule {}
