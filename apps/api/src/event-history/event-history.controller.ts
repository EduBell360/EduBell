import { Controller, Get, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { EventHistoryService } from "./event-history.service";

@ApiTags("event-history")
@Controller({ path: "event-history", version: "1" })
export class EventHistoryController {
  constructor(private readonly eventHistoryService: EventHistoryService) {}

  @Get()
  findAllForEvent(@CurrentAccount() account: AccountContext, @Query("eventId") eventId: string) {
    return this.eventHistoryService.findAllForEvent(account.id, eventId);
  }
}
