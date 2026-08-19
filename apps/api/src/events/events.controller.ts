import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { EventsService } from "./events.service";
import { CreateEventDto } from "./dto/create-event.dto";
import { UpdateEventDto } from "./dto/update-event.dto";
import { EventResponseDto } from "./dto/event-response.dto";

@ApiTags("events")
@ApiBearerAuth()
@Controller({ path: "events", version: "1" })
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Get()
  @ApiOkResponse({ type: EventResponseDto, isArray: true })
  findAll(
    @CurrentAccount() account: AccountContext,
    @Query("sourceDocumentId") sourceDocumentId?: string,
  ): Promise<EventResponseDto[]> {
    return this.eventsService.findAllForAccount(account.id, sourceDocumentId);
  }

  @Get(":id")
  @ApiOkResponse({ type: EventResponseDto })
  findOne(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<EventResponseDto> {
    return this.eventsService.findOneForAccount(account.id, id);
  }

  @Post()
  @ApiOkResponse({ type: EventResponseDto })
  create(@CurrentAccount() account: AccountContext, @Body() dto: CreateEventDto): Promise<EventResponseDto> {
    return this.eventsService.create(account.id, dto);
  }

  @Patch(":id")
  @ApiOkResponse({ type: EventResponseDto })
  update(
    @CurrentAccount() account: AccountContext,
    @Param("id") id: string,
    @Body() dto: UpdateEventDto,
  ): Promise<EventResponseDto> {
    return this.eventsService.update(account.id, id, dto);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<void> {
    return this.eventsService.remove(account.id, id);
  }

  /// Part 23 (Review Extracted Events) — no body: editing and confirming
  /// are separate actions (PATCH for edits, this for "looks good").
  @Post(":id/confirm")
  @ApiOkResponse({ type: EventResponseDto })
  confirm(@CurrentAccount() account: AccountContext, @Param("id") id: string): Promise<EventResponseDto> {
    return this.eventsService.confirmReview(account.id, id);
  }
}
