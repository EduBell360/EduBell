import { Controller, Get, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiQuery, ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { EventHistoryService } from "./event-history.service";
import { EventHistoryEntryDto } from "./dto/event-history-entry.dto";

@ApiTags("event-history")
@ApiBearerAuth()
@Controller({ path: "event-history", version: "1" })
export class EventHistoryController {
  constructor(private readonly eventHistoryService: EventHistoryService) {}

  @Get()
  @ApiQuery({ name: "eventId", required: true })
  @ApiOkResponse({ type: EventHistoryEntryDto, isArray: true })
  findAllForEvent(
    @CurrentAccount() account: AccountContext,
    @Query("eventId") eventId: string,
  ): Promise<EventHistoryEntryDto[]> {
    return this.eventHistoryService.findAllForEvent(account.id, eventId);
  }
}
