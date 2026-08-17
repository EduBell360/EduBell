import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { EventsService } from "./events.service";
import { CreateEventDto } from "./dto/create-event.dto";
import { UpdateEventDto } from "./dto/update-event.dto";

@ApiTags("events")
@Controller({ path: "events", version: "1" })
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Get()
  findAll(@CurrentAccount() account: AccountContext) {
    return this.eventsService.findAllForAccount(account.id);
  }

  @Post()
  create(@CurrentAccount() account: AccountContext, @Body() dto: CreateEventDto) {
    return this.eventsService.create(account.id, dto);
  }

  @Patch(":id")
  update(@CurrentAccount() account: AccountContext, @Param("id") id: string, @Body() dto: UpdateEventDto) {
    return this.eventsService.update(account.id, id, dto);
  }

  @Delete(":id")
  remove(@CurrentAccount() account: AccountContext, @Param("id") id: string) {
    return this.eventsService.remove(account.id, id);
  }
}
