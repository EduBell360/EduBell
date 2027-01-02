import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { AcceptInvitationDto, FamilyDto, FamilyInvitationDto, InviteAdultDto, MergeSummaryDto, VerifyInvitationDto } from "./dto/family.dto";
import { FamilyService } from "./family.service";

@ApiTags("family")
@ApiBearerAuth()
@Controller({ path: "family", version: "1" })
export class FamilyController {
  constructor(private readonly familyService: FamilyService) {}

  @Get()
  @ApiOkResponse({ type: FamilyDto })
  getFamily(@CurrentAccount() account: AccountContext): Promise<FamilyDto> {
    return this.familyService.getFamily(account);
  }

  @Post("invites")
  @ApiOkResponse({ type: FamilyDto })
  invite(@CurrentAccount() account: AccountContext, @Body() dto: InviteAdultDto): Promise<FamilyDto> {
    return this.familyService.invite(account, dto.email);
  }

  @Delete("invites/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  cancelInvite(@CurrentAccount() account: AccountContext, @Param("id", ParseUUIDPipe) id: string): Promise<void> {
    return this.familyService.cancelInvite(account, id);
  }

  @Delete("adults/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  removeAdult(@CurrentAccount() account: AccountContext, @Param("id", ParseUUIDPipe) id: string): Promise<void> {
    return this.familyService.removeAdult(account, id);
  }

  @Post("leave")
  @HttpCode(HttpStatus.NO_CONTENT)
  leave(@CurrentAccount() account: AccountContext): Promise<void> {
    return this.familyService.leave(account);
  }

  /// Invitations sent to the signed-in adult's own email.
  @Get("invitations")
  @ApiOkResponse({ type: FamilyInvitationDto, isArray: true })
  listInvitations(@CurrentAccount() account: AccountContext): Promise<FamilyInvitationDto[]> {
    return this.familyService.listInvitations(account);
  }

  @Post("invitations/:id/code")
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(HttpStatus.ACCEPTED)
  sendInvitationCode(@CurrentAccount() account: AccountContext, @Param("id", ParseUUIDPipe) id: string): Promise<void> {
    return this.familyService.sendInvitationCode(account, id);
  }

  @Post("invitations/:id/verify")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  verifyInvitation(@CurrentAccount() account: AccountContext, @Param("id", ParseUUIDPipe) id: string, @Body() dto: VerifyInvitationDto): Promise<void> {
    return this.familyService.verifyInvitation(account, id, dto.code);
  }

  /// What joining would bring together, to show before it happens.
  @Get("invitations/:id/merge-summary")
  @ApiOkResponse({ type: MergeSummaryDto })
  getMergeSummary(@CurrentAccount() account: AccountContext, @Param("id", ParseUUIDPipe) id: string): Promise<MergeSummaryDto> {
    return this.familyService.getMergeSummary(account, id);
  }

  @Post("invitations/:id/accept")
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: FamilyDto })
  acceptInvitation(@CurrentAccount() account: AccountContext, @Param("id", ParseUUIDPipe) id: string, @Body() dto: AcceptInvitationDto): Promise<FamilyDto> {
    return this.familyService.acceptInvitation(account, id, dto.mergeSameChildIds);
  }
}
