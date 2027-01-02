import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Post } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";
import { ParentsService } from "./parents.service";
import { ConfirmEmailChangeDto, RequestEmailChangeDto } from "./dto/change-email.dto";
import { UpdateParentDto } from "./dto/update-parent.dto";
import { ParentProfileDto } from "./dto/parent-profile.dto";

@ApiTags("parents")
@ApiBearerAuth()
@Controller({ path: "parents", version: "1" })
export class ParentsController {
  constructor(private readonly parentsService: ParentsService) {}

  @Get("me")
  @ApiOkResponse({ type: ParentProfileDto })
  getSelf(@CurrentAccount() account: AccountContext): Promise<ParentProfileDto> {
    return this.parentsService.getSelf(account.id);
  }

  @Patch("me")
  @ApiOkResponse({ type: ParentProfileDto })
  updateSelf(@CurrentAccount() account: AccountContext, @Body() dto: UpdateParentDto): Promise<ParentProfileDto> {
    return this.parentsService.updateSelf(account.id, dto);
  }

  /// Changing the sign-in email takes a code sent to the new address. Same
  /// limits as the sign-in code, for the same reasons (see AuthController).
  @Post("me/email")
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(HttpStatus.ACCEPTED)
  requestEmailChange(@Body() dto: RequestEmailChangeDto): Promise<void> {
    return this.parentsService.requestEmailChange(dto.email);
  }

  @Post("me/email/confirm")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: ParentProfileDto })
  confirmEmailChange(@CurrentAccount() account: AccountContext, @Body() dto: ConfirmEmailChangeDto): Promise<ParentProfileDto> {
    return this.parentsService.confirmEmailChange(account.id, dto.email, dto.code);
  }

  /// Account/data deletion (spec §47). Soft-deletes the account plus its
  /// children and documents — see ParentsService.deleteSelf for exactly
  /// what is and isn't touched.
  @Delete("me")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  deleteSelf(@CurrentAccount() account: AccountContext): Promise<void> {
    return this.parentsService.deleteSelf(account.id);
  }
}
